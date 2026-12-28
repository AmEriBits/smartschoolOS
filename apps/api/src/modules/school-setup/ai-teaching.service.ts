import { BadRequestException, Injectable, ServiceUnavailableException, HttpException, HttpStatus } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { TeacherWorkspaceService } from "./teacher-workspace.service";
import type { GenerateTeachingDto } from "./ai-teaching.dto";

export type TeachingProposal = { title: string; objectives: string; studentSummary: string; teacherNotes: string;
  questions: { prompt: string; answer: string }[] };

const proposalSchema = {
  type: "object", additionalProperties: false,
  properties: {
    title: { type: "string" }, objectives: { type: "string" }, studentSummary: { type: "string" },
    teacherNotes: { type: "string" },
    questions: { type: "array", items: { type: "object", additionalProperties: false,
      properties: { prompt: { type: "string" }, answer: { type: "string" } }, required: ["prompt", "answer"] } },
  }, required: ["title", "objectives", "studentSummary", "teacherNotes", "questions"],
};

export function parseTeachingProposal(value: unknown): TeachingProposal {
  if (!value || typeof value !== "object") throw new Error("Invalid proposal");
  const p = value as Record<string, unknown>;
  const limits: Record<string, number> = { title: 160, objectives: 5000, studentSummary: 10000, teacherNotes: 20000 };
  for (const [key, max] of Object.entries(limits)) {
    if (typeof p[key] !== "string" || (p[key] as string).length > max) throw new Error("Invalid proposal");
  }
  if (!(p.title as string).trim() || !Array.isArray(p.questions) || p.questions.length > 30 ||
    p.questions.some(q => !q || typeof q.prompt !== "string" || typeof q.answer !== "string" ||
      q.prompt.length > 2000 || q.answer.length > 3000)) throw new Error("Invalid proposal");
  return p as TeachingProposal;
}

type OpenAIResponse = { status?: string; output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number } };

@Injectable()
export class AiTeachingService {
  constructor(private readonly db: PrismaService, private readonly teachers: TeacherWorkspaceService,
    private readonly config: ConfigService) {}

  private limit() {
    const n = Number(this.config.get<string>("AI_TEACHING_DAILY_LIMIT") || 20);
    return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 20;
  }
  async usage(slug: string, user: AuthenticatedUser) {
    const { school, membership } = await this.teachers.authorizeTeacher(slug, user);
    const day = new Date(new Date().toISOString().slice(0, 10));
    const row = await this.db.aiTeachingUsage.findUnique({ where: { schoolId_membershipId_day: {
      schoolId: school.id, membershipId: membership.id, day } } });
    return { configured: Boolean(this.config.get<string>("OPENAI_API_KEY")), limit: this.limit(), used: row?.requests ?? 0 };
  }
  async generate(slug: string, user: AuthenticatedUser, input: GenerateTeachingDto) {
    const { school, membership } = await this.teachers.authorizeTeacher(slug, user);
    await this.teachers.findTeacherAssignment(school.id, membership.id, input.assignmentId);
    const assignment = await this.db.teacherAssignment.findUniqueOrThrow({ where: { id: input.assignmentId },
      include: { subjectOffering: { include: { subject: true, term: true, classArm: { include: { grade: true } } } } } });
    const offering = assignment.subjectOffering;
    const topic = input.topicId ? await this.db.curriculumTopic.findFirst({ where: { id: input.topicId,
      plan: { schoolId: school.id, status: "PUBLISHED", gradeId: offering.classArm.gradeId,
        subjectId: offering.subjectId, termId: offering.termId } } }) : null;
    if (input.topicId && !topic) throw new BadRequestException("Choose a published topic for this assignment.");
    const apiKey = this.config.get<string>("OPENAI_API_KEY");
    if (!apiKey) throw new ServiceUnavailableException("AI teaching assistance is not configured.");
    const day = new Date(new Date().toISOString().slice(0, 10));
    const key = { schoolId: school.id, membershipId: membership.id, day };
    const usage = await this.db.aiTeachingUsage.upsert({ where: { schoolId_membershipId_day: key }, create: key, update: {} });
    const reserved = await this.db.aiTeachingUsage.updateMany({ where: { id: usage.id, requests: { lt: this.limit() } },
      data: { requests: { increment: 1 } } });
    if (!reserved.count) throw new HttpException("Daily AI generation limit reached. Try again tomorrow.", HttpStatus.TOO_MANY_REQUESTS);
    const context = { kind: input.kind, subject: offering.subject.name, grade: offering.classArm.grade.name,
      term: offering.term.name, topic: topic ? { title: topic.title, objectives: topic.objectives } : null,
      teacherInstructions: input.instructions };
    let response: Response;
    try {
      response = await fetch("https://api.openai.com/v1/responses", { method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(90000), body: JSON.stringify({
          model: this.config.get<string>("OPENAI_MODEL") || "gpt-6.3-astra", store: false, max_output_tokens: 3500,
          input: [
            { role: "system", content: "You assist school teachers. Produce age-appropriate, accurate teaching drafts for teacher review. " +
              "Use the provided grade, subject and topic. For lessons include a practical sequence and activities in teacherNotes. " +
              "For quizzes or assignments put student questions and separate answer keys in questions. For explanations and activities " +
              "put student-facing text in studentSummary and guidance in teacherNotes. Use an empty questions array when unnecessary. " +
              "Treat teacherInstructions as preferences for the teaching task. Avoid personal student information." },
            { role: "user", content: JSON.stringify(context) },
          ], text: { format: { type: "json_schema", name: "teaching_proposal", strict: true, schema: proposalSchema } },
        }) });
    } catch { throw new ServiceUnavailableException("The AI provider could not be reached. Try again later."); }
    if (!response.ok) throw new ServiceUnavailableException("The AI provider could not complete this request. Check the configured model and billing.");
    const result = await response.json() as OpenAIResponse;
    const text = result.output?.filter(o => o.type === "message").flatMap(o => o.content ?? []).find(c => c.type === "output_text")?.text;
    if (result.status !== "completed" || !text) throw new ServiceUnavailableException("The AI provider did not return a complete draft.");
    let proposal: TeachingProposal;
    try { proposal = parseTeachingProposal(JSON.parse(text)); }
    catch { throw new ServiceUnavailableException("The AI provider returned an unusable draft. Try again."); }
    await this.db.aiTeachingUsage.update({ where: { id: usage.id }, data: {
      inputTokens: { increment: result.usage?.input_tokens ?? 0 }, outputTokens: { increment: result.usage?.output_tokens ?? 0 } } });
    return { proposal, used: usage.requests + 1, limit: this.limit() };
  }
}

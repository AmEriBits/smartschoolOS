import { describe, expect, it } from "vitest";
import { parseTeachingProposal } from "../../apps/api/src/modules/school-setup/ai-teaching.service";

const proposal = { title: "Fractions", objectives: "Compare fractions", studentSummary: "Practice comparing.",
  teacherNotes: "Use diagrams.", questions: [{ prompt: "Which is larger, 1/2 or 1/4?", answer: "1/2" }] };

describe("teaching draft parsing", () => {
  it("accepts a complete editable proposal", () => {
    expect(parseTeachingProposal(proposal)).toEqual(proposal);
  });
  it("rejects incomplete and oversized proposals", () => {
    expect(() => parseTeachingProposal({ ...proposal, title: "" })).toThrow();
    expect(() => parseTeachingProposal({ ...proposal, questions: [{ prompt: "Question" }] })).toThrow();
    expect(() => parseTeachingProposal({ ...proposal, questions: Array(31).fill(proposal.questions[0]) })).toThrow();
    expect(() => parseTeachingProposal({ ...proposal, teacherNotes: "x".repeat(20001) })).toThrow();
  });
});

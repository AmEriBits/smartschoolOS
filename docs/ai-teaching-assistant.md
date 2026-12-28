# AI Teaching Assistant

Teachers can generate lesson, quiz, assignment, explanation and activity drafts from an assigned
subject and optional published curriculum topic. Teachers review and edit the preview. Lessons open
in the lesson planner. Quizzes and assignments save as private classwork drafts with a separate
teacher guide and answer key. Sharing remains a separate teacher action.

## Configuration

Set these variables on the NestJS API server or in the root local `.env`:

- `OPENAI_API_KEY` — OpenAI API project key.
- `OPENAI_MODEL` — optional model ID, default `gpt-6.3-astra`. Choose a model available to your project that supports structured outputs.
- `AI_TEACHING_DAILY_LIMIT` — optional per-school teacher request limit, default 20 per UTC day.

Apply the new Prisma migration to the intended database using
`npm run db:deploy --workspace=@smartschools/api`, then restart the API.
Open **Teacher workspace → Lesson planner & resources → AI Teaching Assistant**.

API usage is billed separately from ChatGPT. Check your OpenAI project billing and model access
before generating. Requests consume a daily allowance even when the provider fails. Token usage
is recorded for completed responses. The app sends subject, grade, term, selected topic and
teacher-entered instructions. Avoid entering student names or personal information.

Official references [OpenAI quickstart](https://developers.openai.com/api/docs/quickstart)
and [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

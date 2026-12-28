# Lesson planner and teaching resources

Teachers create lesson plans for assigned classes, optionally link a published curriculum topic,
record objectives, private notes, a date and duration, and mark preparation as draft, ready or completed.
A ready or completed lesson can share its student summary and attached resources with the class.
Private teacher notes are excluded from the student view.

## Local setup

1. Apply the Prisma migrations to the intended local database with
   `npm run db:deploy --workspace=@smartschools/api`.
2. Set the existing Supabase URL and server-side key in the root `.env`.
3. Create the teaching resource bucket with
   `npm run storage:setup-teaching-resources --workspace=@smartschools/api`.
4. Start the API and web app and sign in as an assigned teacher. Open **Lesson planner & resources**.
   Students in the class can open **Shared lesson materials**.

The default bucket is `teaching-resources`. Set `TEACHING_RESOURCES_BUCKET` on the API and setup
script to use another name. PDF, DOC, DOCX, PPT and PPTX files up to 20 MB are supported.
Uploads and downloads require a working Supabase Storage project. The setup command changes the
configured Supabase project, so check the project before running it. No bucket is created by the API.

A lesson can be unshared by editing it and clearing the share option. Previously issued download
links expire after 60 seconds. Failed uploads may leave pending resource records.

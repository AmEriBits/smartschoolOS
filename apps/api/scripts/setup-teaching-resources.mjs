import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
const bucket = process.env.TEACHING_RESOURCES_BUCKET || "teaching-resources";
if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY.");
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data: buckets, error: listError } = await client.storage.listBuckets();
if (listError) throw new Error(listError.message);
const existing = buckets.find(b => b.name === bucket);
if (existing) {
  if (existing.public) throw new Error("The existing teaching resources bucket must be private.");
  console.log("Teaching resources bucket already exists.");
} else {
  const { error } = await client.storage.createBucket(bucket, { public: false, fileSizeLimit: 20971520,
    allowedMimeTypes: ["application/pdf", "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"] });
  if (error) throw new Error(error.message);
  console.log("Teaching resources bucket created.");
}

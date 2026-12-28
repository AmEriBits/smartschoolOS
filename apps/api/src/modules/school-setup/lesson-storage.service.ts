import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createClient } from "@supabase/supabase-js";

export const RESOURCE_TYPES: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

@Injectable()
export class LessonStorageService {
  constructor(private readonly config: ConfigService) {}
  bucketName() { return this.config.get<string>("TEACHING_RESOURCES_BUCKET") || "teaching-resources"; }
  private bucket() {
    const url = this.config.get<string>("SUPABASE_URL");
    const key = this.config.get<string>("SUPABASE_SERVICE_ROLE_KEY") || this.config.get<string>("SUPABASE_SECRET_KEY");
    if (!url || !key) throw new ServiceUnavailableException("Teaching resource storage is not configured.");
    return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
      .storage.from(this.bucketName());
  }
  fileType(name: string) {
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    const contentType = RESOURCE_TYPES[ext];
    if (!contentType) throw new BadRequestException("Choose a PDF, Word or PowerPoint file.");
    return { ext, contentType };
  }
  async upload(path: string) {
    const { data, error } = await this.bucket().createSignedUploadUrl(path);
    if (error || !data) throw new ServiceUnavailableException("Could not prepare the upload. Check the teaching resources bucket.");
    return data.token;
  }
  async confirm(path: string, size: number, contentType: string) {
    const { data, error } = await this.bucket().info(path);
    if (error || !data) throw new BadRequestException("The uploaded file is not available yet.");
    if (data.size !== size || data.contentType !== contentType) throw new BadRequestException("The uploaded file size or type does not match.");
  }
  async download(path: string, name: string) {
    const { data, error } = await this.bucket().createSignedUrl(path, 60, { download: name });
    if (error || !data) throw new ServiceUnavailableException("Could not open the resource.");
    return { url: data.signedUrl };
  }
}

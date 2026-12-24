import { Module } from "@nestjs/common";
import { PlatformOperatorGuard } from "./platform-operator.guard";
import { SuperAdminGuard } from "./super-admin.guard";
import { SupabaseAuthGuard } from "./supabase-auth.guard";
import { SupabaseAuthService } from "./supabase-auth.service";

@Module({
  providers: [PlatformOperatorGuard, SuperAdminGuard, SupabaseAuthGuard, SupabaseAuthService],
  exports: [PlatformOperatorGuard, SuperAdminGuard, SupabaseAuthGuard, SupabaseAuthService],
})
export class AuthModule {}

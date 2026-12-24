import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createClient, type User } from "@supabase/supabase-js";
import type { AuthenticatedUser } from "./authenticated-user";

@Injectable()
export class SupabaseAuthService {
  constructor(private readonly config: ConfigService) {}

  async verifyAccessToken(accessToken: string): Promise<AuthenticatedUser> {
    const client = createClient(this.requiredConfig("SUPABASE_URL"), this.requiredPublishableKey(), {
      auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    });
    const { data, error } = await client.auth.getUser(accessToken);

    if (error || !data.user) {
      throw new UnauthorizedException("The Supabase access token is invalid or expired.");
    }

    return this.toAuthenticatedUser(data.user);
  }

  async inviteUserByEmail(email: string, redirectTo: string): Promise<User> {
    const client = createClient(
      this.requiredConfig("SUPABASE_URL"),
      this.requiredConfig("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } },
    );
    const { data, error } = await client.auth.admin.inviteUserByEmail(email, { redirectTo });

    if (error || !data.user) {
      throw new ServiceUnavailableException(
        `Supabase could not send the invitation${error?.message ? `: ${error.message}` : "."}`,
      );
    }

    return data.user;
  }

  async inviteOrRecoverUserByEmail(email: string, redirectTo: string): Promise<User> {
    const existingUser = await this.findExistingUserByEmail(email);
    if (existingUser) {
      await this.sendPasswordRecoveryLink(email, redirectTo, "account recovery link");
      return existingUser;
    }

    const { data, error } = await this.createAdminClient().auth.admin.inviteUserByEmail(email, { redirectTo });
    if (error || !data.user) {
      throw new ServiceUnavailableException(
        `Supabase could not invite the school administrator${error?.message ? `: ${error.message}` : "."}`,
      );
    }

    return data.user;
  }

  async invitePlatformOperatorByEmail(email: string, redirectTo: string): Promise<User> {
    const existingUser = await this.findExistingUserByEmail(email);
    if (existingUser) {
      await this.sendPasswordRecoveryLink(email, redirectTo, "operator account recovery link");
      return existingUser;
    }

    const { data, error } = await this.createAdminClient().auth.admin.inviteUserByEmail(email, { redirectTo });
    if (error || !data.user) {
      throw new ServiceUnavailableException(
        `Supabase could not invite the platform operator${error?.message ? `: ${error.message}` : "."}`,
      );
    }
    return data.user;
  }

  async createUserWithPassword(email: string, password: string): Promise<User> {
    const client = createClient(
      this.requiredConfig("SUPABASE_URL"),
      this.requiredConfig("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } },
    );
    const { data, error } = await client.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (error || !data.user) {
      throw new ServiceUnavailableException("Supabase could not create the student sign-in.");
    }

    return data.user;
  }

  async updateUserPassword(userId: string, password: string): Promise<void> {
    const client = createClient(
      this.requiredConfig("SUPABASE_URL"),
      this.requiredConfig("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } },
    );
    const { error } = await client.auth.admin.updateUserById(userId, { password });
    if (error) {
      throw new ServiceUnavailableException("Supabase could not update the student password.");
    }
  }

  async deleteUser(userId: string): Promise<void> {
    const client = createClient(
      this.requiredConfig("SUPABASE_URL"),
      this.requiredConfig("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } },
    );
    const { error } = await client.auth.admin.deleteUser(userId);
    if (error) {
      throw new ServiceUnavailableException("Supabase could not remove an incomplete student account.");
    }
  }

  async verifyPassword(
    email: string,
    password: string,
    expectedUserId: string,
  ): Promise<void> {
    const client = createClient(
      this.requiredConfig("SUPABASE_URL"),
      this.requiredPublishableKey(),
      { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } },
    );
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.user || data.user.id !== expectedUserId) {
      throw new UnauthorizedException("The current password is incorrect.");
    }
  }

  private requiredConfig(key: string): string {
    const value = this.config.get<string>(key)?.trim();
    if (!value) {
      throw new ServiceUnavailableException(`${key} must be configured before this operation is available.`);
    }

    return value;
  }

  private requiredPublishableKey(): string {
    const value =
      this.config.get<string>("SUPABASE_PUBLISHABLE_KEY")?.trim() ||
      this.config.get<string>("SUPABASE_ANON_KEY")?.trim();
    if (!value) {
      throw new ServiceUnavailableException(
        "SUPABASE_PUBLISHABLE_KEY must be configured before authentication is available.",
      );
    }

    return value;
  }

  private createAdminClient() {
    return createClient(
      this.requiredConfig("SUPABASE_URL"),
      this.requiredConfig("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } },
    );
  }

  private async findExistingUserByEmail(email: string): Promise<User | undefined> {
    const perPage = 1000;
    const adminClient = this.createAdminClient();

    for (let page = 1; ; page += 1) {
      const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
      if (error) {
        throw new ServiceUnavailableException("Supabase could not check for an existing account.");
      }

      const existingUser = data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
      if (existingUser) return existingUser;
      if (data.users.length < perPage) return undefined;
    }
  }

  private async sendPasswordRecoveryLink(email: string, redirectTo: string, context: string): Promise<void> {
    const client = createClient(
      this.requiredConfig("SUPABASE_URL"),
      this.requiredPublishableKey(),
      { auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false } },
    );
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      throw new ServiceUnavailableException(`Supabase could not send the ${context}: ${error.message}`);
    }
  }

  private toAuthenticatedUser(user: User): AuthenticatedUser {
    return {
      id: user.id,
      email: user.email ?? null,
      emailConfirmedAt: user.email_confirmed_at ?? null,
    };
  }
}

import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20, 'Valid refresh token is required'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(20, 'Valid refresh token is required'),
});

export const updateCredentialsSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newEmail: z.string().trim().email('Valid email is required').optional(),
    newPassword: z.string().min(4, 'New password must be at least 4 characters').optional(),
  })
  .refine((data) => Boolean(data.newEmail) || Boolean(data.newPassword), {
    message: 'Enter a new email or a new password',
    path: ['newEmail'],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
export type UpdateCredentialsInput = z.infer<typeof updateCredentialsSchema>;

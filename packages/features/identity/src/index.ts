export * from './model/credentials.ts';
export * from './model/national-id.ts';
export * from './model/no-enumeration.ts';
export * from './api/transport.ts';
export * from './api/identity.ts';
export { IDENTITY_NAMESPACE, registerIdentityLocales } from './locales.ts';
// ADR-FE-007 §5: the sign-in screens live here, one implementation for all
// three apps. Exported as components (not lazy route tables) because a host
// mounts its login EAGERLY: it is the recovery path when a chunk cannot load.
export { default as OfficerLoginPage } from './routes/officer-login.tsx';
export type { OfficerLoginPageProps } from './routes/officer-login.tsx';
export { default as CitizenLoginPage } from './routes/citizen-otp.tsx';
export type { CitizenLoginPageProps } from './routes/citizen-otp.tsx';
export { SessionExpiryNotice } from './ui/SessionExpiryNotice.tsx';
// S06: staff administration and officer activation.
export { createStaffRoutes, createActivationRoutes } from './routes/index.tsx';
// The pages are NOT re-exported: they load lazily through the route factories, and a
// barrel export would pull them into every app that imports a sign-in screen.
export * from './model/staff.ts';
export * from './model/role-table.ts';

/**
 * Test environment. Imported before anything else: ES imports are hoisted,
 * so these assignments live in their own module. Email, push and webhooks
 * never leave the process.
 */
process.env.RESEND_API_KEY = 'integration-test-not-a-real-key';
process.env.RESEND_FROM = 'noreply@example.com';
process.env.APP_URL = 'http://localhost:4002';
process.env.SVIX_API_KEY = '';

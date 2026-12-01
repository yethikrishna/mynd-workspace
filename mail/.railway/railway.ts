import {
  defineRailway,
  group,
  postgres,
  preserve,
  project,
  service,
} from "railway/iac";

export default defineRailway((ctx) => {
  const production = ctx.isEnvironment("production");
  const database = postgres("postgres");
  const appUrl = production
    ? "https://redakt.app"
    : "https://redakt-staging.up.railway.app";

  // Background jobs: Focus preparation, Gmail watch renewal. Reachable only on
  // Railway's private network; the web app calls it with WORKER_API_TOKEN.
  const worker = service("redakt-worker", {
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/worker/Dockerfile",
    },
    healthcheck: "/readyz",
    healthcheckTimeout: 120,
    deploy: {
      restartPolicyType: "ALWAYS",
      // Railway sends SIGTERM, then SIGKILL after this many seconds. The worker
      // stops taking jobs and gives active ones SHUTDOWN_TIMEOUT_MS to finish.
      drainingSeconds: 60,
    },
    env: {
      PORT: "8080",
      DEMO_MODE: "false",
      SHUTDOWN_TIMEOUT_MS: "45000",
      DATABASE_URL: database.env.DATABASE_URL,
      // Operators set a random value of at least 32 characters. The web app
      // reads it from here.
      WORKER_API_TOKEN: preserve(),
      BETTER_AUTH_SECRET: preserve(),
      BETTER_AUTH_SECRETS: preserve(),
      REDAKT_ENCRYPTION_KEYS: preserve(),
      BETTER_AUTH_URL: appUrl,
      GOOGLE_CLIENT_ID: preserve(),
      GOOGLE_CLIENT_SECRET: preserve(),
      GOOGLE_PUBSUB_TOPIC: preserve(),
      GOOGLE_PUBSUB_AUDIENCE: preserve(),
      GOOGLE_PUBSUB_SERVICE_ACCOUNT_EMAIL: preserve(),
      AI_GATEWAY_API_KEY: preserve(),
      STALWART_URL: "https://mail.redakt.app",
      STALWART_ADMIN_USER: preserve(),
      STALWART_ADMIN_SECRET: preserve(),
    },
  });

  const app = service("redakt", {
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "apps/web/Dockerfile",
    },
    healthcheck: "/api/health",
    healthcheckTimeout: 300,
    deploy: {
      preDeployCommand: ["node scripts/migrate.mjs"],
      restartPolicyMaxRetries: 5,
    },
    env: {
      PORT: "3000",
      // Staging must use live mode to exercise OAuth and Gmail against its
      // isolated database. Demo mode remains a local, explicit choice.
      DEMO_MODE: "false",
      DATABASE_URL: database.env.DATABASE_URL,
      MAIL_HOSTNAME: "mail.redakt.app",
      BETTER_AUTH_SECRET: preserve(),
      BETTER_AUTH_SECRETS: preserve(),
      REDAKT_ENCRYPTION_KEYS: preserve(),
      BETTER_AUTH_URL: appUrl,
      // These values are different in staging and production. Operators enter
      // them in Railway; IaC keeps them without putting credentials in Git.
      GOOGLE_CLIENT_ID: preserve(),
      GOOGLE_CLIENT_SECRET: preserve(),
      GOOGLE_CTA_ENABLED: production ? preserve() : "true",
      GOOGLE_PUBSUB_TOPIC: preserve(),
      GOOGLE_PUBSUB_AUDIENCE: preserve(),
      GOOGLE_PUBSUB_SERVICE_ACCOUNT_EMAIL: preserve(),
      MAIL_SYNC_CRON_SECRET: preserve(),
      STALWART_URL: "https://mail.redakt.app",
      STALWART_ADMIN_USER: preserve(),
      STALWART_ADMIN_SECRET: preserve(),
      AI_GATEWAY_API_KEY: preserve(),
      WORKER_URL: "http://${{redakt-worker.RAILWAY_PRIVATE_DOMAIN}}:8080",
      WORKER_API_TOKEN: worker.env.WORKER_API_TOKEN,
    },
  });

  const productionOnlyResources = production
    ? [
        ...group("Demo", [
          service("redakt-demo", {
            build: {
              builder: "DOCKERFILE",
              dockerfilePath: "apps/web/Dockerfile",
            },
            healthcheck: "/api/health",
            healthcheckTimeout: 300,
            deploy: {
              restartPolicyMaxRetries: 5,
            },
            env: {
              PORT: "3000",
              DEMO_MODE: "true",
              DEMO_SANDBOX_MODE: "true",
              BETTER_AUTH_URL: "https://demo.redakt.app",
              MAIL_HOSTNAME: "mail.redakt.app",
            },
          }),
        ]),
        // redakt-admin is deployed independently from this repository. Keeping
        // its production shape here prevents an IaC apply from deleting it.
        service("redakt-admin", {
          build: {
            builder: "DOCKERFILE",
            dockerfilePath: "Dockerfile",
          },
          healthcheck: "/api/health",
          healthcheckTimeout: 120,
          deploy: {
            restartPolicyMaxRetries: 5,
          },
          env: {
            ADMIN_PASSWORD: preserve(),
            ADMIN_USERNAME: preserve(),
            ANALYTICS_DATABASE_URL: preserve(),
            DEMO_MODE: preserve(),
            DEPLOYMENT_ENVIRONMENT: preserve(),
            NEXT_TELEMETRY_DISABLED: preserve(),
          },
        }),
      ]
    : [];

  return project("redakt", {
    resources: [
      group("Application", [app, worker, database]),
      ...productionOnlyResources,
    ],
  });
});

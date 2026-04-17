CREATE TABLE "stripe_event" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"receivedAt" timestamp DEFAULT now() NOT NULL
);

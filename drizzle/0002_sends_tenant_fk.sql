-- Composite foreign keys need a unique index on the referenced columns first.
CREATE UNIQUE INDEX "campaigns_id_company_idx" ON "campaigns" USING btree ("id","company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_id_company_idx" ON "employees" USING btree ("id","company_id");--> statement-breakpoint
ALTER TABLE "sends" ADD COLUMN "company_id" uuid;--> statement-breakpoint
-- Backfill existing rows from their campaign. A send whose employee belongs to
-- a different company is cross-tenant data; the employee foreign key below
-- rejects it, so the migration fails loudly instead of keeping it.
UPDATE "sends" SET "company_id" = "campaigns"."company_id" FROM "campaigns" WHERE "campaigns"."id" = "sends"."campaign_id";--> statement-breakpoint
ALTER TABLE "sends" ALTER COLUMN "company_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "sends" DROP CONSTRAINT "sends_campaign_id_campaigns_id_fk";--> statement-breakpoint
ALTER TABLE "sends" DROP CONSTRAINT "sends_employee_id_employees_id_fk";--> statement-breakpoint
ALTER TABLE "sends" ADD CONSTRAINT "sends_campaign_company_fk" FOREIGN KEY ("campaign_id","company_id") REFERENCES "public"."campaigns"("id","company_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sends" ADD CONSTRAINT "sends_employee_company_fk" FOREIGN KEY ("employee_id","company_id") REFERENCES "public"."employees"("id","company_id") ON DELETE cascade ON UPDATE no action;

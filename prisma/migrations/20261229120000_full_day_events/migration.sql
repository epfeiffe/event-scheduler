-- Add an event availability mode and date-level participant responses.
ALTER TABLE "public"."ScheduledEvent"
ADD COLUMN "fullDay" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "public"."EventResponse"
ADD COLUMN "availableDates" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

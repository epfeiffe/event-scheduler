-- CreateTable
CREATE TABLE "public"."ScheduledEvent" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "timeZone" TEXT NOT NULL,
    "authorHash" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "expiresAtMs" BIGINT NOT NULL,

    CONSTRAINT "ScheduledEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."EventWindow" (
    "eventId" UUID NOT NULL,
    "startMs" BIGINT NOT NULL,
    "endMs" BIGINT NOT NULL,

    CONSTRAINT "EventWindow_positive" CHECK ("endMs" > "startMs"),
    CONSTRAINT "EventWindow_pkey" PRIMARY KEY ("eventId","startMs")
);

-- CreateTable
CREATE TABLE "public"."EventResponse" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "ownerHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slotsMs" BIGINT[] NOT NULL,

    CONSTRAINT "EventResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScheduledEvent_expiresAtMs_idx" ON "public"."ScheduledEvent"("expiresAtMs");

-- CreateIndex
CREATE UNIQUE INDEX "EventResponse_eventId_ownerHash_key" ON "public"."EventResponse"("eventId", "ownerHash");

-- AddForeignKey
ALTER TABLE "public"."EventWindow" ADD CONSTRAINT "EventWindow_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."ScheduledEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EventResponse" ADD CONSTRAINT "EventResponse_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."ScheduledEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

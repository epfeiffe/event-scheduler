-- CreateTable
CREATE TABLE "public"."ScheduledEvent" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "timeZone" TEXT NOT NULL,
    "authorHash" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ScheduledEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."EventWindow" (
    "eventId" UUID NOT NULL,
    "start" TIMESTAMPTZ(3) NOT NULL,
    "end" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EventWindow_positive" CHECK ("end" > "start"),
    CONSTRAINT "EventWindow_pkey" PRIMARY KEY ("eventId","start")
);

-- CreateTable
CREATE TABLE "public"."EventResponse" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "ownerHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slots" TIMESTAMPTZ(3)[] NOT NULL,

    CONSTRAINT "EventResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScheduledEvent_expiresAt_idx" ON "public"."ScheduledEvent"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "EventResponse_eventId_ownerHash_key" ON "public"."EventResponse"("eventId", "ownerHash");

-- AddForeignKey
ALTER TABLE "public"."EventWindow" ADD CONSTRAINT "EventWindow_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."ScheduledEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EventResponse" ADD CONSTRAINT "EventResponse_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."ScheduledEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

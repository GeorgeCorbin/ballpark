ALTER TABLE "Player" ADD COLUMN "analyticsExcluded" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "AnalyticsVisit" (
 "playerId" TEXT NOT NULL, "date" TEXT NOT NULL, "source" TEXT NOT NULL,
 "returning" BOOLEAN NOT NULL DEFAULT false, "shareReferral" BOOLEAN NOT NULL DEFAULT false,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AnalyticsVisit_pkey" PRIMARY KEY ("playerId", "date")
);
CREATE INDEX "AnalyticsVisit_createdAt_idx" ON "AnalyticsVisit"("createdAt");
CREATE INDEX "Event_createdAt_idx" ON "Event"("createdAt");

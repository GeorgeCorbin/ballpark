CREATE TABLE "QuestionSuggestion" (
 "id" TEXT NOT NULL, "contentHash" TEXT NOT NULL, "question" TEXT NOT NULL,
 "estimate" TEXT NOT NULL DEFAULT '', "sourceUrl" TEXT NOT NULL DEFAULT '',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "QuestionSuggestion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "QuestionSuggestion_contentHash_key" ON "QuestionSuggestion"("contentHash");
CREATE INDEX "QuestionSuggestion_createdAt_idx" ON "QuestionSuggestion"("createdAt");

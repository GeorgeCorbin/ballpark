CREATE TABLE "QuestionFeedback" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "vote" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "QuestionFeedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "QuestionFeedback_vote_check" CHECK ("vote" IN (-1, 1))
);
CREATE UNIQUE INDEX "QuestionFeedback_playerId_questionId_key" ON "QuestionFeedback"("playerId", "questionId");
CREATE INDEX "QuestionFeedback_questionId_idx" ON "QuestionFeedback"("questionId");
ALTER TABLE "QuestionFeedback" ADD CONSTRAINT "QuestionFeedback_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionFeedback" ADD CONSTRAINT "QuestionFeedback_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

import { describe, it, expect } from "vitest";
import { questionSchema, scheduleSchema } from "../lib/validation";
const question = {
  text: "How many seconds are in a minute?",
  category: "Science",
  difficulty: "easy",
  unit: "seconds",
  target: "60",
  reference: "An hour has sixty minutes.",
  explanation: "There are sixty seconds in a minute.",
  fact: "",
  sources: [
    {
      url: "https://example.com/source",
      description: "Editorial validation fixture, not a published fact.",
    },
  ],
  verifiedAt: "2026-01-01",
  status: "approved",
  eligible: true,
};
describe("publication validation", () => {
  it("accepts verified content and a range containing its reference value", () => {
    expect(questionSchema.safeParse(question).success).toBe(true);
    expect(
      questionSchema.safeParse({ ...question, low: "50", high: "70" }).success,
    ).toBe(true);
  });
  it.each([
    { low: "50" },
    { high: "70" },
    { low: "61", high: "70" },
    { low: "50", high: "59" },
    { low: "70", high: "50" },
    { target: "0" },
    { target: "-1" },
    { target: "Infinity" },
    { target: "1e80" },
    { target: "9".repeat(81) },
    { sources: [] },
    { verifiedAt: "" },
    { verifiedAt: "not-a-date" },
    { verifiedAt: "2999-01-01" },
    { status: "draft" },
    { reference: "" },
    {
      sources: [{ url: "http://example.com", description: "Insecure source" }],
    },
  ])("rejects unsafe or unpublishable content: %j", (patch) => {
    expect(questionSchema.safeParse({ ...question, ...patch }).success).toBe(
      false,
    );
  });
  it("allows an explicitly ineligible draft without a verification date or sources", () => {
    expect(
      questionSchema.safeParse({
        ...question,
        status: "draft",
        eligible: false,
        sources: [],
        verifiedAt: undefined,
      }).success,
    ).toBe(true);
  });
  it("preserves very large decimal answers exactly", () => {
    const target = "123456789012345678901234567890.123456789";
    expect(questionSchema.parse({ ...question, target }).target).toBe(target);
  });
});
describe("schedule validation", () => {
  const ids = ["a", "b", "c", "d", "e"];
  it("accepts leap day and keeps question order", () => {
    expect(
      scheduleSchema.parse({ date: "2028-02-29", questionIds: ids })
        .questionIds,
    ).toEqual(ids);
  });
  it.each([
    "2027-02-29",
    "2026-02-30",
    "2026-13-01",
    "2026-1-01",
    "not-a-date",
  ])("rejects invalid calendar date %s", (date) => {
    expect(scheduleSchema.safeParse({ date, questionIds: ids }).success).toBe(
      false,
    );
  });
  it.each([
    ["a", "a", "c", "d", "e"],
    ["a", "b", "c", "d"],
    ["a", "b", "c", "d", "e", "f"],
  ])("requires exactly five distinct questions: %j", (...questionIds) => {
    expect(
      scheduleSchema.safeParse({ date: "2028-02-29", questionIds }).success,
    ).toBe(false);
  });
});

it('requires actual boundaries for a source-reported answer range',()=>{
 expect(questionSchema.safeParse({...question,answerDisplay:'range'}).success).toBe(false);
 expect(questionSchema.parse({...question,answerDisplay:'range',low:'50',high:'70',answerSource:'Example Institute'})).toMatchObject({answerDisplay:'range',answerSource:'Example Institute'});
 expect(questionSchema.parse({...question,low:'50',high:'70'}).answerDisplay).toBe('value');
});

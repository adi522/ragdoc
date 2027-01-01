import { verifyCitations } from "./citations.js";

export const REFUSAL_TEXT = "The documents do not cover that.";

// One derived state for the bubble. A model answer without a verified quote is
// a refusal: the UI can never show unverified text in answer styling.
export function deriveAnswer(modelResult, passages) {
  const citations = verifyCitations(modelResult?.citations, passages);
  const modelSaidAnswerable = Boolean(modelResult?.answerable);
  if (!modelSaidAnswerable) {
    const said = String(modelResult?.answer || "").trim();
    return { answerable: false, text: said || REFUSAL_TEXT, citations: [] };
  }
  if (!citations.length) {
    return { answerable: false, text: REFUSAL_TEXT, citations: [] };
  }
  return { answerable: true, text: String(modelResult?.answer || "").trim(), citations };
}

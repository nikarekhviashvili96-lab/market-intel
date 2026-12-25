// The address of the group's tab (SPEC-0018 REQ-1803): for now to the first country this reader has — which one depends
// on who asks and on what is stored — and "not found" for a reader who has none.
import { toFirstCountry } from "@/lib/economy/first-country";

export const GET = () => toFirstCountry("emerging-markets");

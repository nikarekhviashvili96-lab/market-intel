// The Euro area's entry (SPEC-0024 §4.1): HICP and core HICP of the changing composition, on a year; the ECB's deposit
// facility rate; the unemployment rate from the ECB's data portal; real GDP on a year; US dollars per euro.
import { advancedEconomy, oneDecimal, onYear, stored } from "./advanced-economy";

export const EURO_AREA = advancedEconomy({
  slug: "euro-area",
  name: "Euro area",
  inflation: { tile: onYear("CP0000EZCCM086NEST"), transform: "yoy" },
  rate: { tile: stored("ECBDFR"), name: "ECB deposit facility rate", average: true },
  unemployment: oneDecimal("ECBUNEMPEA"),
  growth: onYear("CLVMNACSCAB1GQEA"),
  currency: stored("DEXUSEU"),
  other: { tile: onYear("00XEFDEZCCM086NEST"), line: { name: "Core inflation YoY", transform: "yoy" } },
});

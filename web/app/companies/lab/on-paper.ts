"use client";

// Whether a view of the lab is drawn for the screen or for paper ("Save as PDF", SPEC-0028 REQ-2852; ./Paper): on paper nothing can be
// pressed and nothing is measured, so what a press would open stands open and a picture has the width of the sheet.
import { createContext, useContext } from "react";

export const OnPaper = createContext(false);
export const useOnPaper = (): boolean => useContext(OnPaper);

/** The width between the margins of an A4 sheet (app/globals.css, "@page valuation"), in CSS pixels. */
export const SHEET = 680;

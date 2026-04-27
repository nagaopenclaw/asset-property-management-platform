import type { Page } from 'playwright';

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Type text character-by-character with human-like random delays.
 * Includes a 5% chance of a longer micro-pause per character.
 */
export async function humanType(page: Page, selector: string, text: string): Promise<void> {
  // Use fill() for React-controlled inputs — it properly sets the value
  // and dispatches input/change events that React's synthetic event system picks up
  await page.fill(selector, text);
  await delay(200 + Math.random() * 300);
}

/**
 * Fill this in per target workflow during Phase 2.
 */
export default {
  targetUrl: 'http://localhost:3000/your-route',
  viewport: { width: 390, height: 844 }, // Mobile default; swap to 1280x800 for desktop
  settleMs: 150,

  // Optional: sign in, dismiss banners, or seed state before chaos begins
  async setup(page) {},

  // Eligible user actions the chaos runner can randomly combine
  actions: [
    {
      name: 'click-primary-action',
      async isEligible(page) {
        const button = page.getByRole('button', { name: 'Add' });
        return (await button.isVisible()) && (await button.isEnabled());
      },
      async perform(page, _random) {
        await page.getByRole('button', { name: 'Add' }).click();
        return 'Clicked Add';
      },
    },
    {
      name: 'type-edge-case-text',
      async isEligible(page) {
        return page.getByRole('textbox').first().isVisible();
      },
      async perform(page, random) {
        const edgeCaseInputs = ['', '   ', 'A'.repeat(120), '🔥 Emoji & <script>'];
        const chosenText = edgeCaseInputs[Math.floor(random() * edgeCaseInputs.length)];
        await page.getByRole('textbox').first().fill(chosenText);
        return `Filled "${chosenText.slice(0, 20)}"`;
      },
    },
  ],

  // Optional: custom logical/DOM rules checked after every single step
  async checkInvariants(_page) {
    const errors = [];
    // Example: if (count < 1 || count > 10) errors.push(`Count out of bounds: ${count}`);
    return errors;
  },
};

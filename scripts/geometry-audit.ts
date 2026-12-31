export type GeometryViolation = {
  type: 'horizontal-overflow' | 'broken-image' | 'clipped-control' | 'overlapping-controls';
  detail: string;
};

/** The one Playwright `Page` method this needs, so churn doesn't depend on Playwright. */
export type EvaluatingPage = {
  evaluate<Result>(pageFunction: () => Result | Promise<Result>): Promise<Result>;
};

/**
 * Runs inside page.evaluate() to catch deterministic layout defects.
 * Returns an array of structured violation objects.
 */
export async function runGeometryAudit(page: EvaluatingPage): Promise<GeometryViolation[]> {
  return page.evaluate(() => {
    const violations: GeometryViolation[] = [];
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // 1. Horizontal overflow check
    const scrollWidth = document.documentElement.scrollWidth;
    if (scrollWidth > viewportWidth + 1) {
      violations.push({
        type: 'horizontal-overflow',
        detail: `Document scrollWidth (${scrollWidth}px) exceeds viewport (${viewportWidth}px)`,
      });
    }

    // 2. Broken images check
    for (const image of document.querySelectorAll('img')) {
      const rect = image.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && (!image.complete || image.naturalWidth === 0)) {
        violations.push({
          type: 'broken-image',
          detail: `Image failed to load: ${image.src || image.alt || 'unnamed img'}`,
        });
      }
    }

    // 3. Interactive controls clipped off-screen or overlapping each other
    const interactiveSelector = 'button, a[href], input, select, textarea, [role="button"]';
    const visibleControls: { element: Element; label: string; rect: DOMRect }[] = [];

    for (const element of document.querySelectorAll(interactiveSelector)) {
      const style = window.getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }

      const rect = element.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;

      const label =
        element.getAttribute('aria-label') ||
        element.textContent?.trim().slice(0, 30) ||
        element.tagName.toLowerCase();

      // Check horizontal clipping outside the viewport
      if (rect.right > viewportWidth + 2 || rect.left < -2) {
        violations.push({
          type: 'clipped-control',
          detail: `Control "${label}" extends past horizontal viewport bounds (left=${Math.round(rect.left)}, right=${Math.round(rect.right)}, viewport=${viewportWidth})`,
        });
      }

      // Only compare controls currently within the vertical viewport
      if (rect.bottom > 0 && rect.top < viewportHeight) {
        visibleControls.push({ element, label, rect });
      }
    }

    // 4. Pairwise overlap check on sibling/unrelated interactive controls
    for (const [i, first] of visibleControls.entries()) {
      for (const second of visibleControls.slice(i + 1)) {
        // Ignore parent-child nesting (e.g., an icon button inside a card link)
        if (first.element.contains(second.element) || second.element.contains(first.element)) {
          continue;
        }

        const overlapX = Math.max(
          0,
          Math.min(first.rect.right, second.rect.right) - Math.max(first.rect.left, second.rect.left)
        );
        const overlapY = Math.max(
          0,
          Math.min(first.rect.bottom, second.rect.bottom) - Math.max(first.rect.top, second.rect.top)
        );

        // Flag meaningful overlap (> 4px in both axes)
        if (overlapX > 4 && overlapY > 4) {
          violations.push({
            type: 'overlapping-controls',
            detail: `"${first.label}" overlaps "${second.label}" by ${Math.round(overlapX)}x${Math.round(overlapY)}px`,
          });
        }
      }
    }

    return violations;
  });
}

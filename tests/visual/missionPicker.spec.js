import { test, expect } from '@playwright/test';
import { enableTouch } from './quality.js';

test('flight selection follows keyboard focus across the ends of the list', async ({
    page
}) => {
    await page.goto('/3d-plane/');
    const cards = page.locator('.mission-card');
    const selected = page.locator('.mission-card[aria-pressed=true]');
    await expect(cards).toHaveCount(5);
    await cards.first().focus();
    for (const [key, index] of [
        ['ArrowLeft', 4],
        ['ArrowRight', 0],
        ['End', 4],
        ['ArrowUp', 3],
        ['Home', 0],
        ['ArrowDown', 1]
    ]) {
        await page.keyboard.press(key);
        const card = cards.nth(index);
        await expect(card).toBeFocused();
        await expect(selected).toHaveCount(1);
        await expect(card).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.mission-brief h1')).toHaveText(
            await card.locator('strong').innerText()
        );
        await expect(page.locator('.mission-aircraft')).toContainText(
            await card.locator('.mission-copy span').textContent()
        );
    }
    await expect(page.locator('#fly-button')).toHaveText('Play Luxeuil');
});

test('all five flights stay readable and tappable on compact screens', async ({
    browser
}, info) => {
    const page = await browser.newPage({
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce'
    });
    await enableTouch(page);
    await page.goto('/3d-plane/');
    const cards = page.locator('.mission-card');
    await expect(cards).toHaveCount(5);
    for (const [width, height, side, bottom] of [
        [320, 568, 0, 0],
        [568, 320, 0, 0],
        [852, 320, 59, 21],
        [768, 1024, 0, 20]
    ]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(
            ({ side, bottom }) => {
                const css = document.documentElement.style;
                for (const edge of ['left', 'right'])
                    css.setProperty('--safe-' + edge, side + 'px');
                css.setProperty('--safe-bottom', bottom + 'px');
            },
            { side, bottom }
        );
        for (const card of await cards.all()) {
            await card.tap();
            await expect(card).toHaveAttribute('aria-pressed', 'true');
            const problems = await card.evaluate((button) => {
                const issues = [];
                const box = button.getBoundingClientRect();
                const menu = document.querySelector('#mission-select');
                if (
                    menu.scrollHeight > menu.clientHeight ||
                    menu.scrollWidth > menu.clientWidth
                )
                    issues.push('scroll');
                if (box.height < 44 || box.width < 44) issues.push('target');
                const badge = button
                    .querySelector('.mission-badge')
                    ?.getBoundingClientRect();
                const code = button.querySelector('small');
                const labels = [
                    button.querySelector('strong'),
                    button.querySelector('.mission-copy span'),
                    code
                ];
                for (const label of labels) {
                    if (!label.offsetHeight) continue;
                    const range = document.createRange();
                    range.selectNodeContents(label);
                    const rect = range.getBoundingClientRect();
                    if (
                        rect.left < box.left ||
                        rect.right > box.right ||
                        rect.top < box.top ||
                        rect.bottom > box.bottom ||
                        range.getClientRects().length !== 1
                    )
                        issues.push('clipped or wrapped ' + label.textContent);
                    for (const mark of [
                        badge,
                        label === code ? null : code.getBoundingClientRect()
                    ]) {
                        if (
                            mark &&
                            rect.left < mark.right &&
                            mark.left < rect.right &&
                            rect.top < mark.bottom &&
                            mark.top < rect.bottom
                        )
                            issues.push('obscured ' + label.textContent);
                    }
                }
                return issues;
            });
            expect(problems, width + '×' + height).toEqual([]);
        }
        await expect(page.locator('#fly-button')).toHaveText('Play Al Dhafra');
        await expect(page.locator('.mission-aircraft')).toContainText(
            'Rafale C'
        );
        await page.screenshot({
            path: info.outputPath('selector-' + width + '.png')
        });
    }
    await page.close();
});

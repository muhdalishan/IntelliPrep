import { expect, test } from '@playwright/test';

// One student's whole journey, through the real website, API, database and AI:
// sign in → add a subject → upload notes → ask Nova about them (with the source) → take a quiz made from
// them → see the result on My progress → open the subject's mind map. Runs as the local test
// student "sara", and deletes the subject it made at the end.

const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:8000/api';
const STUDENT = 'sara';
const NOTES = `# Photosynthesis

Photosynthesis is how plants make glucose from carbon dioxide and water using light energy.
It happens in the chloroplasts, which contain the green pigment chlorophyll.

## Light-dependent reactions
These take place in the thylakoid membranes. Light splits water (photolysis), releasing oxygen,
and the energy is stored in ATP and NADPH.

## The Calvin cycle
The light-independent reactions take place in the stroma. The enzyme RuBisCO fixes carbon dioxide
onto RuBP, and ATP and NADPH from the light reactions turn it into glucose.

## Limiting factors
The rate of photosynthesis is limited by light intensity, carbon dioxide concentration and
temperature. Above about 40 degrees Celsius the enzymes start to denature.
`;

let subjectId: string | null = null;

test.afterAll(async ({ request }) => {
  if (subjectId) {
    await request.delete(`${API}/workspace/subjects/${subjectId}`, { headers: { 'X-Dev-User': STUDENT } });
  }
});

test('a student goes from sign-in to a quiz, their progress and a mind map', async ({ page }) => {
  await page.addInitScript(student => localStorage.setItem('dev_student', student), STUDENT);
  const subjectName = `E2E Biology ${Date.now()}`;

  // Sign in (local mode accepts any email and password).
  await page.goto('/');
  await page.getByRole('button', { name: 'Log in' }).first().click();
  await page.locator('input[type="email"]').fill('e2e.student@example.com');
  await page.locator('input[type="password"]').fill('a-long-password');
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard/);

  // Add a subject; it's saved to the account.
  await page.getByRole('button', { name: 'Add a subject' }).click();
  await page.locator('input[name="name"]').fill(subjectName);
  await page.locator('input[name="teacher"]').fill('Dr. Test');
  await page.locator('form').getByRole('button', { name: 'Add subject' }).click();
  await page.getByText(subjectName).first().click();
  await expect(page).toHaveURL(/\/subject\/[0-9a-f-]{36}/);
  subjectId = page.url().match(/subject\/([0-9a-f-]{36})/)![1];

  // Upload notes and wait until they're processed.
  await page.goto(`/subject/${subjectId}?tab=upload`);
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'photosynthesis.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(NOTES),
  });
  await expect(page.getByText('photosynthesis.md').first()).toBeVisible();
  await expect
    .poll(async () => {
      const response = await page.request.get(`${API}/documents?subject_id=${subjectId}`, {
        headers: { 'X-Dev-User': STUDENT },
      });
      const documents = await response.json();
      return documents[0]?.status;
    }, { timeout: 120_000, intervals: [2_000] })
    .toBe('completed');

  // Ask Nova about the notes: the answer comes from them and names the file it used.
  await page.goto(`/subject/${subjectId}?tab=overview`);
  await page.getByRole('button', { name: 'Ask Nova' }).click();
  await page.getByPlaceholder(/anything/).fill('Where do the light-dependent reactions happen?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/thylakoid/i).first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/photosynthesis\.md, p\. 1/).first()).toBeVisible();
  await page.keyboard.press('Escape');

  // Take a quiz made from the notes.
  await page.goto(`/subject/${subjectId}?tab=quiz&focus=${encodeURIComponent('Photosynthesis')}`);
  await page.getByRole('button', { name: 'Make quiz' }).click();
  const options = page.getByRole('radiogroup', { name: 'Options' }).getByRole('radio');
  await expect(options.first()).toBeVisible({ timeout: 150_000 });
  for (let i = 0; i < 20; i++) {
    await options.nth(i % 4).click();  // a mix of answers, some right and some wrong
    const finish = page.getByRole('button', { name: /^Finish/ });
    if (await finish.isVisible()) {
      await finish.click();
      break;
    }
    await page.getByRole('button', { name: 'Next question' }).click();
  }
  await expect(page.getByText(/\d+\s*\/\s*\d+|\d+%/).first()).toBeVisible({ timeout: 60_000 });

  // My progress knows about the answers.
  await page.goto(`/progress?subject=${subjectId}`);
  await expect(page.getByRole('heading', { name: subjectName })).toBeVisible();
  await expect(page.getByText(/You've answered \d+ question/)).toBeVisible();

  // The mind map is made from the notes.
  await page.goto(`/subject/${subjectId}?tab=mindmap`);
  await expect(page.getByRole('tree', { name: `Mind map of ${subjectName}` })).toBeVisible({ timeout: 150_000 });
  expect(await page.getByRole('treeitem').count()).toBeGreaterThan(3);
});

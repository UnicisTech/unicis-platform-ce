import { expect, test } from '@playwright/test';
import common from '../../../locales/en/common.json';
import rm from '../../../locales/en/rm.json';
import rpa from '../../../locales/en/rpa.json';
import tia from '../../../locales/en/tia.json';
import pia from '../../../locales/en/pia.json';
import { defaultProcedure } from '../../../lib/tia/helpers';
import {
  createDatabaseClient,
  createFixtureTask,
  readFixtureTask,
  readState,
  statePath,
} from './fixtures';

test.use({ storageState: statePath('owner.json') });

const db = createDatabaseClient();
test.afterAll(async () => {
  await db.end();
});

function legacyProperties(userId: string) {
  const transfer = structuredClone(defaultProcedure);
  Object.assign(transfer[0], {
    DataExporter: 'Existing exporter',
    CountryDataExporter: 'germany',
    DataImporter: 'Existing importer',
    CountryDataImporter: 'united states',
    TransferScenario: 'controller-to-controller',
    DataAtIssue: 'Customer records',
    HowDataTransfer: 'HTTPS',
    StartDateAssessment: '2026-01-15',
    AssessmentYears: 1,
    LawImporterCountry: 'united states',
  });
  // Exercise all TIA stages rather than the existing two-stage shortcut.
  Object.assign(transfer[1], { LawfulAccess: 'no' });
  for (const stage of transfer)
    for (const key of Object.keys(stage)) {
      if (key.startsWith('Reason'))
        stage[key] = 'Existing assessment justification';
      else if (key.startsWith('Relevant') || key.startsWith('Probability'))
        stage[key] = '1';
    }
  return {
    rm_risk: [
      {
        Risk: 'Existing risk',
        AssetOwner: userId,
        Impact: 'Customer data',
        RawProbability: 50,
        RawImpact: 50,
      },
      {
        RiskTreatment: 'Mitigation plan',
        TreatmentCost: '100',
        TreatmentStatus: 50,
        TreatedProbability: 20,
        TreatedImpact: 20,
      },
    ],
    rpa_procedure: [
      {
        reviewDate: '2026-01-15',
        controller: 'Existing controller',
        dpo: userId,
      },
      {
        purpose: 'Existing purpose',
        category: ['master'],
        datasubject: ['customers'],
        retentionperiod: '12',
        specialcategory: ['none'],
        commentsretention: 'Existing retention',
      },
      { recipientType: 'internaldepartment', recipientdetails: 'Support' },
      {
        datatransfer: false,
        recipient: 'Existing recipient',
        country: 'germany',
        guarantee: ['none'],
      },
      { toms: ['databackup'] },
      Object.fromEntries(
        [
          'involveProfiling',
          'useAutomated',
          'involveSurveillance',
          'processedSpecialCategories',
          'isBigData',
          'dataSetsCombined',
          'multipleControllers',
          'imbalanceInRelationship',
          'innovativeTechnologyUsed',
          'transferredOutside',
          'rightsRestricted',
          'piaNeeded',
        ].map((key) => [key, 'no'])
      ),
    ],
    tia_procedure: transfer,
    pia_risk: [
      {
        isDataProcessingNecessary: 'necessary',
        isDataProcessingNecessaryAssessment: 'Required for service',
        isProportionalToPurpose: 'proportional',
        isProportionalToPurposeAssessment: 'Limited processing',
      },
      {
        confidentialityRiskProbability: 'severe',
        confidentialityRiskSecurity: 'extreme',
        confidentialityAssessment: 'Existing assessment',
      },
      {
        availabilityRiskProbability: 'severe',
        availabilityRiskSecurity: 'extreme',
        availabilityAssessment: 'Existing assessment',
      },
      {
        transparencyRiskProbability: 'severe',
        transparencyRiskSecurity: 'extreme',
        transparencyAssessment: 'Existing assessment',
      },
      {
        guarantees: 'Contractual controls',
        securityMeasures: 'MFA',
        securityCompliance: 'Planned',
        dealingWithResidualRisk: 'acceptable',
        dealingWithResidualRiskAssessment: 'Existing assessment',
        supervisoryAuthorityInvolvement: 'no',
      },
    ],
  };
}

const modules = [
  {
    path: 'risk-management',
    tab: common.rm,
    action: common['rm-register-risk-record'],
    steps: Object.values(rm.steps),
  },
  {
    path: 'rpa',
    tab: common['rpa-activities'],
    action: common['create-rpa'],
    steps: Object.values(rpa.steps),
  },
  {
    path: 'tia',
    tab: common.tia,
    action: common['create-tia'],
    steps: Object.values(tia.steps),
  },
  {
    path: 'pia',
    tab: common.pia,
    action: common['create-pia'],
    steps: Object.values(pia.steps),
  },
];

for (const assessment of modules) {
  test(`${assessment.path}: shared task picker, step navigation and dismissal remain usable on desktop and mobile`, async ({
    page,
  }) => {
    const state = readState();
    const emptyTitle = `Legacy picker ${assessment.path} ${Date.now()}`;
    const empty = await createFixtureTask(db, emptyTitle);
    const existing = await createFixtureTask(
      db,
      `Legacy assessment ${assessment.path}`,
      legacyProperties(state.users.member.id)
    );
    const previous = (await readFixtureTask(db, existing.id)).properties;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const [width, height, theme] of [
      [1280, 800, 'light'],
      [375, 667, 'dark'],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/teams/${state.slug}/${assessment.path}`);
      await page.evaluate((theme) => {
        localStorage.setItem('theme', theme);
        document.documentElement.classList.toggle('dark', theme === 'dark');
      }, theme);
      await page
        .getByRole('main')
        .getByRole('button', { name: common.create, exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      const picker = dialog.getByRole('combobox', { name: /^Task/ });
      await picker.click();
      await page.getByRole('combobox').last().fill(emptyTitle);
      await page.getByRole('option', { name: new RegExp(emptyTitle) }).click();
      await dialog
        .getByRole('button', { name: common.next, exact: true })
        .click();
      if (width < 640) {
        await expect(dialog.getByRole('progressbar')).toHaveAttribute(
          'aria-valuenow',
          '1'
        );
      } else {
        await expect(
          dialog.getByRole('button', { name: assessment.steps[0], exact: true })
        ).toHaveAttribute('aria-current', 'step');
      }
      await dialog
        .getByRole('button', { name: common.back, exact: true })
        .click();
      await expect(picker).toContainText(emptyTitle);
      await dialog
        .getByRole('button', { name: common.next, exact: true })
        .click();
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await page
        .getByRole('main')
        .getByRole('button', { name: common.create, exact: true })
        .click();
      await expect(picker).not.toContainText(emptyTitle);
      await dialog
        .getByRole('button', { name: common.close, exact: true })
        .first()
        .click();
      await expect(dialog).not.toBeVisible();

      await page.goto(`/teams/${state.slug}/tasks/${existing.taskNumber}`);
      await page
        .getByRole('tab', { name: assessment.tab, exact: true })
        .click();
      await page
        .getByRole('button', { name: assessment.action, exact: true })
        .click();
      await expect(dialog).toBeVisible();
      for (let index = 0; index < assessment.steps.length; index++) {
        if (width >= 640) {
          const step = dialog.getByRole('button', {
            name: assessment.steps[index],
            exact: true,
          });
          await step.focus();
          await page.keyboard.press('Enter');
          await expect(step).toHaveAttribute('aria-current', 'step');
        } else {
          await expect(dialog.getByRole('progressbar')).toHaveAttribute(
            'aria-valuenow',
            String(index + 1)
          );
        }
        const footer = dialog.getByRole('button', {
          name:
            index === assessment.steps.length - 1 ? common.save : common.next,
          exact: true,
        });
        await expect(footer).toBeVisible();
        const bounds = await footer.boundingBox();
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height);
        if (width < 640 && index < assessment.steps.length - 1)
          await footer.click();
      }
      await dialog
        .getByRole('button', { name: common.close, exact: true })
        .last()
        .click();
      await expect(dialog).not.toBeVisible();
      expect((await readFixtureTask(db, existing.id)).properties).toEqual(
        previous
      );
      expect((await readFixtureTask(db, empty.id)).properties).toEqual({});
    }
    expect(errors).toEqual([]);
  });
}

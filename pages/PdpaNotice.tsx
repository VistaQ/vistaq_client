import React from 'react';
import { PageHeader } from '@/components/app/PageHeader';

interface Props {
  onBack: () => void;
}

const PdpaNotice: React.FC<Props> = ({ onBack }) => {
  return (
    <main className="mx-auto max-w-[60ch] px-4 py-8 text-base sm:py-12">
      <PageHeader title="PDPA Notice" back={{ label: 'Back', onClick: onBack }} />

      <div className="mt-6 flex flex-col gap-8 leading-7">
        <section>
          <h2 className="mb-2 text-lg font-semibold tracking-tight">PERSONAL DATA PROTECTION NOTICE</h2>
          <p>
            This Personal Data Protection Notice ("Notice") is issued pursuant to the Personal Data Protection Act 2010 ("PDPA") of Malaysia. It explains how VistaQ collects, uses, and processes your personal data.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold tracking-tight">1. Collection of Personal Data</h2>
          <p>
            We collect your personal data directly from you when you register for an account, update your profile, or input sales data. This data includes, but is not limited to, your name, NRIC/Passport number (if applicable for Agent verification), email address, contact number, and sales performance metrics.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold tracking-tight">2. Purpose of Processing</h2>
          <p>Your personal data is processed for the following purposes:</p>
          <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
            <li>Verification of your identity as an authorized Agent.</li>
            <li>Administration of the VistaQ platform services.</li>
            <li>Compliance with internal compliance and audit requirements.</li>
            <li>Performance tracking and commission calculation (simulated).</li>
          </ul>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold tracking-tight">3. Disclosure to Third Parties</h2>
          <p>
            Your personal data may be disclosed to related companies, group leaders, trainers, and third-party service providers (such as cloud hosting providers) for the purposes stated above. We ensure that these parties process your data in accordance with the PDPA.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold tracking-tight">4. Your Rights</h2>
          <p>
            Under the PDPA, you have the right to access and correct your personal data held by us. You may also withdraw your consent to the processing of your personal data, subject to contractual restrictions and reasonable notice. To exercise these rights, please contact our support team.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold tracking-tight">5. Consent</h2>
          <p>
            By clicking the checkbox during registration, you acknowledge that you have read this Notice and consent to the processing of your personal data as described herein.
          </p>
        </section>
      </div>
    </main>
  );
};

export default PdpaNotice;

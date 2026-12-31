import type { ReactNode } from 'react';
import { OperatorDetails, TextPage, TextSection } from '@/components/text-page';

function Provider({ name, href, children }: { name: string; href: string; children: ReactNode }) {
  return (
    <li>
      <a href={href} className="text-link underline">
        {name}
      </a>
      : {children}
    </li>
  );
}

export default function PrivacyPage() {
  return (
    <TextPage title="Privacy notice (Datenschutz)">
      <p className="text-lg">
        You can use this site without an account. It sets no cookies, stores nothing in your browser and uses no
        analytics or advertising. The households shown are synthetic.
      </p>
      <TextSection title="Who is responsible">
        <OperatorDetails />
      </TextSection>
      <TextSection title="What is processed when you visit">
        <ul className="grid list-disc gap-3 pl-5">
          <li>
            <strong>Delivering the site.</strong> Your browser sends your IP address, the page you ask for, the
            time and details about the browser. The hosting providers need these to answer you, and may keep them
            in their logs for a limited time.
          </li>
          <li>
            <strong>Limiting requests.</strong> The site counts requests per IP address each minute, so that nobody
            can overload it. The count is held in working memory only and is never saved to the database.
          </li>
          <li>
            <strong>Finding errors.</strong> If something breaks, a report goes to an error tracking service. It
            holds the kind of error, the place in the code and the time. Reports from your browser can include the
            error message. The service sees your IP address while receiving the report, but is set not to store
            it, or a location derived from it.
          </li>
        </ul>
        <p>
          The legal basis is Article 6(1)(f) GDPR. The legitimate interest is running the site safely and
          reliably.
        </p>
      </TextSection>
      <TextSection title="Who receives the data">
        <ul className="grid list-disc gap-3 pl-5">
          <Provider name="Vercel" href="https://vercel.com/legal/privacy-notice">
            hosts this site.
          </Provider>
          <Provider name="Render" href="https://render.com/privacy">
            hosts the service that supplies the bills, in Frankfurt. Its traffic passes through Cloudflare.
          </Provider>
          <Provider name="Sentry" href="https://sentry.io/privacy/">
            receives the error reports and stores them in the EU.
          </Provider>
        </ul>
        <p>
          These are US companies, so data may also be processed in the United States. Vercel, Render and Sentry
          state that they take part in the EU-U.S. Data Privacy Framework.
        </p>
      </TextSection>
      <TextSection title="If you write an email">
        <p>
          Your address and message are used only to answer you, and are deleted once they are no longer needed. The
          legal basis is Article 6(1)(f) GDPR.
        </p>
      </TextSection>
      <TextSection title="Your rights">
        <p>
          You can ask for access to your data, and for its correction, deletion, restriction or transfer. You can
          also complain to a data protection authority, for example where you live.
        </p>
        <p>
          <strong>
            You can object at any time to processing based on Article 6(1)(f) GDPR, for reasons arising from your
            situation.
          </strong>{' '}
          An email to the address above is enough.
        </p>
      </TextSection>
      <p className="text-quiet">Last changed: 31 December 2026</p>
    </TextPage>
  );
}

import { OperatorDetails, TextPage, TextSection } from '@/components/text-page';

export default function LegalNoticePage() {
  return (
    <TextPage title="Legal notice (Impressum)">
      <TextSection title="Who runs this site">
        <p>Information under section 5 of the German Digital Services Act (DDG):</p>
        <OperatorDetails />
      </TextSection>
      <TextSection title="What this site is">
        <p>
          This is an independent demo. The households, meter readings and invoices are synthetic. The results
          are not legal, tax or billing advice, and no supplier has validated them.
        </p>
      </TextSection>
    </TextPage>
  );
}

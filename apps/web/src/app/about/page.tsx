import { OperatorDetails, TextPage, TextSection } from '@/components/text-page';

export default function AboutPage() {
  return (
    <TextPage title="About this site">
      <TextSection title="What it is">
        <p>
          This is an independent demo. The households, meter readings and invoices are synthetic. The results
          are not legal, tax or billing advice, and no supplier has validated them.
        </p>
      </TextSection>
      <TextSection title="Who runs it">
        <OperatorDetails />
      </TextSection>
    </TextPage>
  );
}

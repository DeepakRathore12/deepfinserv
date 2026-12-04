'use client';

import { use } from 'react';
import { LandingEditor } from '../LandingEditor';

export default function EditLandingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <LandingEditor initialId={id} />;
}

/**
 * Synthetic data for the E2E suite. Every value is obviously fake, so a stray record is recognisable as test data.
 * The suite only ever runs against the disposable local database created by `pnpm e2e` (see e2e/global-setup.ts).
 */

/** A valid-looking Indian mobile number from a fixed synthetic prefix. No SMS is sent in test mode. */
export const mobile = () => `90000${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`;

export const applicantOne = {
  name: 'Testuser Applicant One',
  dob: '1990-04-12',
  pan: 'ABCDE1234F',
  email: 'applicant.one@example.test',
  company: 'Testco Private Limited',
  pincode: '560001',
  city: 'Testville',
};

export const applicantTwo = {
  name: 'Testuser Applicant Two',
  dob: '1988-08-20',
  pan: 'BCDEF2345G',
  email: 'applicant.two@example.test',
  company: 'Testco Industries',
  pincode: '452001',
  city: 'Testville',
};

export const callbackRequester = { name: 'Testuser Callback', city: 'Testville' };

import React from 'react';

export const money = (amount, currency) => `$${Number(amount).toLocaleString('en-US', {
  minimumFractionDigits: Number(amount) % 1 ? 2 : 0, maximumFractionDigits: 2
})} ${currency}`;

const zone = { timeZone: 'America/Toronto' };
export const day = (value) => (value ? new Date(value).toLocaleDateString('en-US', { ...zone, month: 'short', day: 'numeric', year: 'numeric' }) : '');
export const dateTime = (value) => (value ? new Date(value).toLocaleString('en-US', { ...zone, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }) : '');

export const CLIENT_STATUS = { lead: 'Lead', contract_sent: 'Contract Sent', active: 'Active Client', paused: 'Paused', churned: 'Churned' };
export const CONTRACT_STATUS = { draft: 'Draft', sent: 'Sent', viewed: 'Viewed', signed: 'Signed', expired: 'Expired', revoked: 'Revoked', void: 'Void' };
export const DRIVE_STATUS = { uploaded: 'Filed', partial: 'Partly filed', failed: 'Failed', not_configured: 'Not set up' };
const TONE = {
  active: 'good', signed: 'good', uploaded: 'good', sent: 'info', viewed: 'info', contract_sent: 'info',
  paused: 'warn', expired: 'warn', partial: 'warn', failed: 'bad', revoked: 'bad', churned: 'bad'
};
export const Tag = ({ value, labels }) => <span className={`tag ${TONE[value] || ''}`}>{labels[value] || value}</span>;

export const EVENTS = {
  created: 'Agreement created and signed by Arveno', link_renewed: 'Signing link renewed', link_revoked: 'Signing link revoked',
  link_emailed: 'Signing link emailed', link_email_failed: 'Signing link email failed',
  viewed: 'Opened by the client', signed: 'Signed by the client', offer_expired: 'Setup offer had ended; regular setup fee applied',
  pdf_generated: 'Signed PDF created', drive_uploaded: 'PDF saved to Google Drive', drive_doc_created: 'Google Doc copy created',
  drive_failed: 'Google Drive filing had a problem', email_sent: 'Notification email sent', email_failed: 'Notification email failed', voided: 'Agreement voided'
};

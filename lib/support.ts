const number = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP?.trim() || '';
export const supportUrl = /^[1-9][0-9]{7,14}$/.test(number) ? 'https://wa.me/' + number : null;

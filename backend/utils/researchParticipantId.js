const { isSchoolEmail } = require('../middleware/schoolAuth');

function getResearchParticipantId(email) {
  if (!isSchoolEmail(email)) return null;
  const digits = email.split('@')[0].replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

module.exports = getResearchParticipantId;

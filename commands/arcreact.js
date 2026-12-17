'use strict';

/**
 * SIGMA MD - safe WhatsApp Channel tools
 * Manual single-bot reactions only; no multi-account or automated poll/quiz voting.
 *
 * Integration:
 *   const { handleChannelCommand } = require('./channel-tools');
 *   // Inside the existing command switch, before the default case:
 *   case 'arcreact': case 'addch': case 'listch': case 'delch':
 *   case 'chinfo': case 'chpollinfo':
 *     return handleChannelCommand({ sock: bad, m, command, text, isCreator, prefix });
 */

const fs = require('fs');
const path = require('path');
const DB_FILE = path.join(__dirname, 'database', 'channel-tools.json');

function readDB() {
  try {
    if (!fs.existsSync(DB_FILE)) return { channels: [] };
    const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return { channels: Array.isArray(data.channels) ? data.channels : [] };
  } catch (_) {
    return { channels: [] };
  }
}
function writeDB(data) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
function parseChannelLink(input) {
  const value = String(input || '').trim();
  const match = value.match(/(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]+)(?:\/(\d+))?/i);
  if (!match) return null;
  return { inviteCode: match[1], messageId: match[2] || null };
}
async function resolveChannel(sock, inviteCode) {
  const meta = await sock.newsletterMetadata('invite', inviteCode);
  const jid = meta?.id || meta?.jid;
  if (!jid || !String(jid).endsWith('@newsletter')) throw new Error('Channel JID resolve nahi hua. Link check karo.');
  return { jid, meta };
}

async function handleChannelCommand({ sock, m, command, text, isCreator, prefix = '.' }) {
  const reply = (msg) => m.reply(msg);
  const ownerOnly = new Set(['addch', 'listch', 'delch']);
  if (ownerOnly.has(command) && !isCreator) return reply('❌ Sirf bot owner ye command use kar sakta hai.');

  if (command === 'arcreact') {
    const [link, emojiRaw] = String(text || '').trim().split(/\s+/);
    const parsed = parseChannelLink(link);
    if (!parsed || !parsed.messageId) return reply(`Usage: ${prefix}arcreact CHANNEL_POST_LINK ❤️\nExample: ${prefix}arcreact https://whatsapp.com/channel/INVITE/123 ❤️`);
    const emoji = emojiRaw || '👍';
    try {
      const { jid } = await resolveChannel(sock, parsed.inviteCode);
      if (typeof sock.newsletterReactMessage !== 'function') throw new Error('Is Baileys connection mein newsletterReactMessage available nahi.');
      await sock.newsletterReactMessage(jid, parsed.messageId, emoji);
      return reply(`✅ Reaction send ho gaya.\nChannel: ${jid}\nPost ID: ${parsed.messageId}\nEmoji: ${emoji}\n\nNote: Ye sirf connected bot account ka ek manual reaction hai.`);
    } catch (err) {
      return reply(`❌ Reaction send nahi hua: ${err.message}`);
    }
  }

  if (command === 'addch') {
    const parsed = parseChannelLink(text);
    if (!parsed) return reply(`Usage: ${prefix}addch CHANNEL_LINK`);
    try {
      const { jid, meta } = await resolveChannel(sock, parsed.inviteCode);
      const db = readDB();
      if (db.channels.some(c => c.jid === jid)) return reply('ℹ️ Ye channel pehle se saved hai.');
      db.channels.push({ jid, inviteCode: parsed.inviteCode, name: meta.name || 'WhatsApp Channel', addedAt: new Date().toISOString() });
      writeDB(db);
      return reply(`✅ Channel saved.\nName: ${meta.name || 'Unknown'}\nJID: ${jid}`);
    } catch (err) { return reply(`❌ Channel add nahi hua: ${err.message}`); }
  }

  if (command === 'listch') {
    const channels = readDB().channels;
    if (!channels.length) return reply('Abhi koi channel saved nahi.');
    return reply('📋 *Saved Channels*\n\n' + channels.map((c, i) => `${i + 1}. ${c.name}\n${c.jid}`).join('\n\n'));
  }

  if (command === 'delch') {
    const parsed = parseChannelLink(text);
    if (!parsed) return reply(`Usage: ${prefix}delch CHANNEL_LINK`);
    try {
      const { jid } = await resolveChannel(sock, parsed.inviteCode);
      const db = readDB();
      const before = db.channels.length;
      db.channels = db.channels.filter(c => c.jid !== jid);
      writeDB(db);
      return reply(before === db.channels.length ? 'ℹ️ Ye channel saved list mein nahi tha.' : `✅ Channel remove kar diya: ${jid}`);
    } catch (err) { return reply(`❌ Channel remove nahi hua: ${err.message}`); }
  }

  if (command === 'chinfo' || command === 'chpollinfo') {
    const parsed = parseChannelLink(text);
    if (!parsed) return reply(`Usage: ${prefix}${command} CHANNEL_LINK`);
    try {
      const { jid, meta } = await resolveChannel(sock, parsed.inviteCode);
      const lines = [
        '📰 *Channel Information*',
        `Name: ${meta.name || 'Not available'}`,
        `JID: ${jid}`,
        `Description: ${meta.description || 'Not available'}`,
        `Subscribers: ${meta.subscribers ?? 'Not available'}`,
        '',
        command === 'chpollinfo'
          ? 'Poll/quiz voting automation enabled nahi hai. Ye command sirf channel metadata dikhati hai.'
          : 'Metadata WhatsApp ke available response par depend karta hai.'
      ];
      return reply(lines.join('\n'));
    } catch (err) { return reply(`❌ Channel info nahi mili: ${err.message}`); }
  }
}

module.exports = { handleChannelCommand, parseChannelLink };

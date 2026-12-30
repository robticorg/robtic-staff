import { emojis } from "../emojis/index.ts";
import { bilingual } from "../../shared/utils/lang-context.ts";

const E = emojis;
const relative = (at: Date) => `<t:${Math.floor(at.getTime() / 1000)}:R>`;

export const giveawayMessages = bilingual(
  {
    giveaway: {
      usage: `${E.warning} Right-click the giveaway message (hold it on a phone), then **Apps → Register giveaway**.`,
      noWinners: `${E.error} No registered giveaway matches that message, or it names no winners.`,
      winnersPosted: `${E.success} Winners posted.`,
      adminOnly: `${E.error} Admins only.`,
      notBot: `${E.error} That message isn't from a giveaway bot.`,
      noEndTime: `${E.error} Couldn't find the giveaway's end time (\`Ends:\` or the embed time).`,
      alreadyEnded: `${E.error} That giveaway already ended.`,
      alreadyRegistered: `${E.warning} That giveaway is already registered.`,
      registered: (channelId: string, endsAt: Date, botId: string) =>
        [`${E.success} Giveaway registered in <#${channelId}>, ends ${relative(endsAt)} (<@${botId}>).`, "-# Staff can now use `@Robtic Staff done @member` for each member who meets the condition."].join("\n"),
    },

    done: {
      usage: `${E.warning} Usage: \`@Robtic Staff done @member\`. Add a giveaway's message ID to pick one.`,
      notStaff: `${E.error} Staff only.`,
      bot: `${E.error} Bots don't take part in giveaways.`,
      saved: (userId: string, channelId: string, endsAt: Date) => `${E.success} <@${userId}> met the giveaway condition in <#${channelId}> (ends ${relative(endsAt)}).`,
      alreadySaved: (userId: string) => `${E.warning} <@${userId}> is already recorded.`,
      pickTitle: (userId: string) => `### 🎉 Which giveaway did <@${userId}> qualify for?`,
      pickPlaceholder: "Choose the giveaway",
      optionLabel: (title: string | null, index: number) => title ?? `Giveaway ${index}`,
      optionDescription: (channelName: string | null, endsAt: string) => `${channelName ? `#${channelName} · ` : ""}ends ${endsAt}`,
      notAuthor: `${E.error} This menu is for whoever ran the command.`,
      giveawayGone: `${E.error} That giveaway is no longer active.`,
    },

    result: {
      title: "## 🎉 Giveaway condition",
      proved: (userId: string, staffId: string) => `${E.success} <@${userId}> met the condition (recorded by <@${staffId}>).`,
      notProved: (userId: string) => `${E.error} <@${userId}> didn't prove they met the condition.`,
      footer: (count: number) => `-# Recorded by staff: ${count}`,
    },
  },
  {
    giveaway: {
      usage: `${E.warning} اضغط كلك يمين على رسالة القيف أواي (أو ضغطة مطولة بالجوال)، ثم **التطبيقات ← تسجيل القيف أواي**.`,
      noWinners: `${E.error} ما فيه قيف أواي مسجّل يطابق الرسالة، أو ما فيها فائزين.`,
      winnersPosted: `${E.success} تم نشر الفائزين.`,
      adminOnly: `${E.error} للأدمن بس.`,
      notBot: `${E.error} الرسالة مو من بوت قيف أواي.`,
      noEndTime: `${E.error} ما لقيت وقت نهاية القيف أواي (\`Ends:\` أو وقت الإمبد).`,
      alreadyEnded: `${E.error} القيف أواي منتهي.`,
      alreadyRegistered: `${E.warning} القيف أواي مسجّل أصلاً.`,
      registered: (channelId: string, endsAt: Date, botId: string) =>
        [`${E.success} تم تسجيل القيف أواي في <#${channelId}>، ينتهي ${relative(endsAt)} (<@${botId}>).`, "-# الطاقم يقدرون يستخدمون `@Robtic Staff done @عضو` لكل عضو ينفّذ الشرط."].join("\n"),
    },

    done: {
      usage: `${E.warning} الطريقة: \`@Robtic Staff done @عضو\`. أضف آيدي رسالة القيف أواي لاختيار واحد.`,
      notStaff: `${E.error} للطاقم بس.`,
      bot: `${E.error} البوتات ما تشارك في القيف أواي.`,
      saved: (userId: string, channelId: string, endsAt: Date) => `${E.success} <@${userId}> نفّذ شرط القيف أواي في <#${channelId}> (ينتهي ${relative(endsAt)}).`,
      alreadySaved: (userId: string) => `${E.warning} <@${userId}> مسجّل أصلاً.`,
      pickTitle: (userId: string) => `### 🎉 أي قيف أواي نفّذ <@${userId}> شرطه؟`,
      pickPlaceholder: "اختر القيف أواي",
      optionLabel: (title: string | null, index: number) => title ?? `قيف أواي ${index}`,
      optionDescription: (channelName: string | null, endsAt: string) => `${channelName ? `#${channelName} · ` : ""}ينتهي ${endsAt}`,
      notAuthor: `${E.error} القائمة لصاحب الأمر بس.`,
      giveawayGone: `${E.error} القيف أواي ما عاد نشط.`,
    },

    result: {
      title: "## 🎉 نتيجة شرط القيف أواي",
      proved: (userId: string, staffId: string) => `${E.success} <@${userId}> نفّذ الشرط (سجّله <@${staffId}>).`,
      notProved: (userId: string) => `${E.error} <@${userId}> ما أثبت تنفيذ الشرط.`,
      footer: (count: number) => `-# سجّلهم الطاقم: ${count}`,
    },
  },
);

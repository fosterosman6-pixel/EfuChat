/** Real web links for sharing. The page at the link opens the right screen in EfuChat (see src/app/+native-intent.tsx). */
const SITE = 'https://efulogistixtech.com/efuchat';

export const shareLink = {
  reel: (id: string) => `${SITE}/reel#${id}`,
  post: (id: string) => `${SITE}/post#${id}`,
  user: (uid: string) => `${SITE}/user#${uid}`,
  item: (id: string) => `${SITE}/item#${id}`,
  app: () => SITE,
};

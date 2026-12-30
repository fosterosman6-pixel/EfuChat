import { dialog } from '../../components/Dialog';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, deleteDoc } from '@react-native-firebase/firestore';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Image, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PostCard } from '../../components/PostCard';
import { Avatar, Button, Icon, IconButton, T } from '../../components/ui';
import { PhotoViewer } from '../../components/PhotoViewer';
import { mwk, priceNow, subscribeMyListings, type Listing } from '../../lib/market';
import { ago } from '../../lib/posts';
import { openDirectChat } from '../../lib/chats';
import { db } from '../../lib/firebase';
import { followCounts, setFollowing, useFollowing } from '../../lib/follows';
import { subscribeUserPosts } from '../../lib/posts';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../lib/theme';
import type { Post, UserProfile } from '../../lib/types';

type Tab = 'Posts' | 'Reels' | 'Market' | 'About';

export default function Profile() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const { profile: me } = useSession();
  const insets = useSafeAreaInsets();
  const following = useFollowing();
  const [person, setPerson] = useState<UserProfile | null | undefined>(undefined);
  const [posts, setPosts] = useState<Post[]>([]);
  const [counts, setCounts] = useState({ followers: 0, following: 0 });
  const [blocked, setBlocked] = useState(false);
  const [tab, setTab] = useState<Tab>('Posts');
  const [listings, setListings] = useState<Listing[]>([]);
  const [photoOpen, setPhotoOpen] = useState(false);
  const isMe = uid === me?.uid;
  const iFollow = following.includes(uid ?? '');

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, 'users', uid), (s) => setPerson(s.exists() ? ({ uid: s.id, ...s.data() } as UserProfile) : null), () => setPerson(null));
  }, [uid]);
  useEffect(() => (uid && me ? subscribeUserPosts(uid, me.uid, setPosts) : undefined), [uid, me]);
  useEffect(() => (uid ? subscribeMyListings(uid, (l) => setListings(l.filter((x) => x.status === 'live' || uid === me?.uid))) : undefined), [uid, me?.uid]);
  useEffect(() => {
    if (uid) followCounts(uid).then(setCounts).catch(() => {});
  }, [uid, iFollow]);
  useEffect(() => {
    if (uid && me && !isMe) getDoc(doc(db, 'users', me.uid, 'blocks', uid)).then((s) => setBlocked(s.exists())).catch(() => {});
  }, [uid, me, isMe]);

  async function toggleFollow() {
    if (!me || !uid) return;
    await setFollowing(me.uid, uid, !iFollow).catch(() => dialog('Could not update', 'Try again.'));
  }

  async function message() {
    if (!me || !person) return;
    const id = await openDirectChat(me, person);
    router.push({ pathname: '/chat/[id]', params: { id } });
  }

  function more() {
    if (!me || !uid) return;
    dialog(person?.name ?? 'Person', undefined, [
      {
        text: blocked ? 'Unblock' : 'Block',
        style: blocked ? 'default' : 'destructive',
        onPress: async () => {
          const ref = doc(db, 'users', me.uid, 'blocks', uid);
          if (blocked) await deleteDoc(ref);
          else {
            await setDoc(ref, { createdAt: serverTimestamp() });
            if (iFollow) await setFollowing(me.uid, uid, false);
          }
          setBlocked(!blocked);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  if (person === null) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top + 20, alignItems: 'center' }}>
        <T style={{ color: colors.muted }}>This account is not available.</T>
      </View>
    );
  }

  const plain = posts.filter((p) => p.kind !== 'reel');
  const reels = posts.filter((p) => p.kind === 'reel');
  const first = person?.name.split(' ')[0] ?? '';
  const data: (Post | Listing | 'about')[] = blocked ? [] : tab === 'Posts' ? plain : tab === 'Reels' ? reels : tab === 'Market' ? listings : ['about'];

  return (
    <>
    <FlatList
      style={{ flex: 1, backgroundColor: colors.surface100 }}
      data={data}
      keyExtractor={(p) => (typeof p === 'string' ? p : p.id)}
      contentContainerStyle={{ gap: 10, paddingBottom: insets.bottom + 20 }}
      ListHeaderComponent={
        <View>
        <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + 6, paddingBottom: 18, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, gap: 12, marginBottom: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
            <IconButton name="back" label="Back" onPress={() => router.back()} />
            {!isMe && <IconButton name="dots" label="More options" onPress={more} />}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16 }}>
            <Pressable accessibilityRole="imagebutton" accessibilityLabel={`${person?.name ?? ''}'s photo. Open`} onPress={() => setPhotoOpen(true)} style={{ borderWidth: 3, borderColor: colors.lime, borderRadius: 28, padding: 3 }}>
              <Avatar name={person?.name ?? ' '} size={88} rounded={22} uri={person?.photoURL} />
            </Pressable>
            <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around' }}>
              <Stat n={plain.length} label="Posts" />
              <Stat n={counts.followers} label="Followers" />
              <Stat n={counts.following} label="Following" />
            </View>
          </View>
          <View style={{ paddingHorizontal: 16, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <T style={{ color: '#FFFFFF', fontSize: 24, fontFamily: fonts.extrabold }}>{person?.name}</T>
              {person?.verified && <Icon name="verified" color={colors.verified} size={22} />}
            </View>
            {person?.handle ? <T style={{ color: colors.soft, fontSize: 13 }}>@{person.handle}</T> : null}
            {(person?.about || person?.town) ? (
              <T style={{ color: colors.soft, fontSize: 15, lineHeight: 21, marginTop: 4 }}>{[person?.about, person?.town].filter(Boolean).join(' · ')}</T>
            ) : null}
          </View>
          {isMe && (
            <View style={{ paddingHorizontal: 16 }}>
              <Pressable accessibilityRole="button" onPress={() => router.push('/edit-profile')} style={{ height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
                <T style={{ color: '#FFFFFF', fontFamily: fonts.extrabold, fontSize: 17 }}>Edit profile</T>
              </Pressable>
            </View>
          )}
          {!isMe && (
            <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
              <Pressable
                accessibilityRole="button"
                onPress={toggleFollow}
                disabled={blocked}
                style={{ flex: 1, height: 52, borderRadius: 14, backgroundColor: iFollow ? 'transparent' : colors.lime, borderWidth: iFollow ? 1 : 0, borderColor: colors.lime, alignItems: 'center', justifyContent: 'center', opacity: blocked ? 0.5 : 1 }}
              >
                <T style={{ color: iFollow ? '#FFFFFF' : colors.navy, fontFamily: fonts.extrabold, fontSize: 17 }}>{iFollow ? 'Following' : 'Follow'}</T>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={message} disabled={blocked} style={{ flex: 1, height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: colors.lime, alignItems: 'center', justifyContent: 'center', opacity: blocked ? 0.5 : 1 }}>
                <T style={{ color: '#FFFFFF', fontFamily: fonts.extrabold, fontSize: 17 }}>Message</T>
              </Pressable>
            </View>
          )}
        </View>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingHorizontal: 8, paddingTop: 6 }}>
          {(['Posts', 'Reels', 'Market', 'About'] as Tab[]).map((t) => {
            const on = tab === t;
            const n = t === 'Posts' ? plain.length : t === 'Reels' ? reels.length : t === 'Market' ? listings.length : 0;
            return (
              <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(t)} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 10 }}>
                <T style={{ fontSize: 17, fontFamily: on ? fonts.extrabold : fonts.semibold, color: on ? colors.ink : colors.muted }}>{n ? `${t} ${n}` : t}</T>
                <View style={{ width: '70%', height: 3, borderRadius: 999, backgroundColor: on ? colors.lime : 'transparent' }} />
              </Pressable>
            );
          })}
        </View>
        </View>
      }
      ListEmptyComponent={
        blocked ? (
          <T style={{ textAlign: 'center', color: colors.muted, padding: 24 }}>You blocked this person.</T>
        ) : (
          <Empty
            icon={tab === 'Market' ? 'bag' : tab === 'Reels' ? 'video' : 'camera'}
            title={tab === 'Market' ? 'Nothing for sale' : tab === 'Reels' ? 'No reels yet' : 'No posts yet'}
            text={isMe ? (tab === 'Market' ? 'Sell something: photo, price, done.' : tab === 'Reels' ? 'Share a short video.' : 'Share your first post with your community.') : `${first} hasn't shared anything here yet.`}
            action={isMe ? { label: tab === 'Market' ? 'Sell something' : tab === 'Reels' ? 'Make a reel' : 'Share your first post', go: tab === 'Market' ? '/sell' : tab === 'Reels' ? '/create-reel' : '/create-post' } : undefined}
          />
        )
      }
      renderItem={({ item }) =>
        item === 'about' ? (
          <About person={person ?? null} posts={plain.length} />
        ) : 'priceMWK' in item ? (
          <ListingRow l={item} />
        ) : (
          <View style={{ paddingHorizontal: 12 }}>
            <PostCard post={item} photo={person?.photoURL} />
          </View>
        )
      }
    />
    <PhotoViewer uri={person?.photoURL} name={person?.name ?? ''} uid={uid} visible={photoOpen} onClose={() => setPhotoOpen(false)} onChange={isMe ? () => { setPhotoOpen(false); router.push('/edit-profile'); } : undefined} />
    </>
  );
}

function Empty({ icon, title, text, action }: { icon: 'bag' | 'video' | 'camera'; title: string; text: string; action?: { label: string; go: '/sell' | '/create-reel' | '/create-post' } }) {
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingTop: 36, paddingHorizontal: 28 }}>
      <View style={{ width: 110, height: 110, borderRadius: 34, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} color={colors.navy} size={52} />
      </View>
      <T style={{ fontSize: 22, fontFamily: fonts.extrabold }}>{title}</T>
      <T style={{ textAlign: 'center', color: colors.muted, fontSize: 16 }}>{text}</T>
      {action && <Button title={action.label} icon="plus" onPress={() => router.push(action.go)} style={{ alignSelf: 'stretch', marginTop: 6 }} />}
    </View>
  );
}

function ListingRow({ l }: { l: Listing }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/market/[id]', params: { id: l.id } })}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 12, padding: 10, borderRadius: 18, backgroundColor: '#FFFFFF' }}
    >
      <View style={{ width: 76, height: 76, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.lime100 }}>
        {l.cover ? <Image source={{ uri: l.cover }} style={{ width: 76, height: 76 }} /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontFamily: fonts.bold, fontSize: 16 }} numberOfLines={1}>{l.title}</T>
        <T style={{ fontFamily: fonts.extrabold, fontSize: 17, color: colors.navy }}>{mwk(priceNow(l))}</T>
        <T style={{ fontSize: 13, color: colors.muted }}>{`${l.town}${l.status !== 'live' ? ` · ${l.status === 'sold' ? 'sold out' : 'paused'}` : ''}`}</T>
      </View>
      <Icon name="chev" color={colors.muted} size={20} />
    </Pressable>
  );
}

function About({ person, posts }: { person: UserProfile | null; posts: number }) {
  const rows: [string, string][] = [
    ['About', person?.about || 'Available'],
    ['Town', person?.town || 'Not set'],
    ['Username', person?.handle ? `@${person.handle}` : 'Not set'],
    ['Account', person?.accountType === 'business' ? 'Business' : person?.accountType === 'creator' ? 'Creator' : 'Personal'],
    ['Joined', person?.createdAt ? `${ago(person.createdAt)} ago` : '—'],
    ['Posts', String(posts)],
  ];
  return (
    <View style={{ marginHorizontal: 12, padding: 16, borderRadius: 18, backgroundColor: '#FFFFFF', gap: 14 }}>
      {rows.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <T style={{ color: colors.muted, fontSize: 16 }}>{k}</T>
          <T style={{ fontFamily: fonts.bold, fontSize: 16, flexShrink: 1, textAlign: 'right' }}>{v}</T>
        </View>
      ))}
    </View>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <T style={{ color: '#FFFFFF', fontSize: 18, fontFamily: fonts.extrabold }}>{n.toLocaleString('en-US')}</T>
      <T style={{ color: colors.soft, fontSize: 12 }}>{label}</T>
    </View>
  );
}

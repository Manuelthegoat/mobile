import { useContext, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import Svg, { Path } from "react-native-svg";
import { call } from "./lib/supabase";
import { BADGES, REASONS, styleScore } from "./lib/shared.js";
import {
  HOT,
  INK,
  LILAC,
  MINT,
  PILLAR_COLOURS,
  SHOW,
  useTheme,
} from "./lib/theme";
import { ago, confirm, plural, today, useData } from "./lib/util";
import { useSession } from "./lib/session";
import type { Battle, Collection, Fit, Person } from "./lib/types";
import { Shelf } from "./shelf";
import {
  Bars,
  Btn,
  Duel,
  Empty,
  Face,
  Grid,
  H,
  Icon,
  IconBtn,
  InTabs,
  Page,
  Panel,
  Ring,
  T,
  Tabs,
  Tick,
  Top,
  Wait,
  s,
  toast,
} from "./ui";

type Data = {
  user: Person & { bio: string; style: string[] };
  mine: boolean;
  blocked: boolean;
  stats: Record<string, number>;
  following: boolean;
  followsYou: boolean;
  followers: number;
  followingCount: number;
  points: number;
  streak: { current: number };
  dna: { tag: string; n: number }[];
  reasons: { reason: string; n: number }[];
  colours: string[];
  badges: Record<string, string>;
  fits: Fit[];
  saved: Fit[] | null;
  battles: Battle[];
};
type Part = {
  label: string;
  have: number;
  target: number;
  max: number;
  points: number;
};
type Tab = "fits" | "saved" | "shelf" | "battles";

export function Profile({ name }: { name: string }) {
  const c = useTheme(),
    tab_ = useContext(InTabs),
    [tab, setTab] = useState<Tab>("fits"),
    [openPillar, setOpen] = useState("");
  const {
    data: p,
    error,
    reload,
    pull,
    refreshing,
  } = useData(
    () => call<Data>("get_profile", { username: name, day: today() }),
    name,
  );
  const { me } = useSession(),
    { data: shelf } = useData(
      () =>
        call<Collection[]>("collections_of", { username: name }).catch(
          () => [] as Collection[],
        ),
      name,
    );
  if (!p) return <Wait error={error} retry={reload} />;
  const u = p.user,
    score = styleScore(p.stats as any) as {
      total: number;
      level: string;
      next: { name: string; at: number } | null;
      pillars: { name: string; points: number; parts: Part[] }[];
    };
  const cols = p.colours.length ? p.colours : [HOT, LILAC, MINT],
    losses = p.stats.fought - p.stats.wins - p.stats.draws,
    sum = p.dna.reduce((a, t) => a + t.n, 0);
  // The single step that adds the most points right now, leaving out things other people decide.
  const next = score.pillars
    .flatMap((x) => x.parts)
    .filter((x) => x.have < x.target && !/Props|won/i.test(x.label))
    .sort((a, b) => b.max / b.target - a.max / a.target)[0];
  const block = async () => {
    if (
      await confirm(
        `Block ${u.username}?`,
        "You won’t see each other’s fits, comments or challenges.",
        "Block",
      )
    ) {
      await call("set_block", { username: u.username, on: true });
      toast("Blocked.");
      await reload();
    }
  };
  const num = (n: string | number, label: string, to?: string) => (
    <Pressable
      disabled={!to}
      accessibilityRole={to ? "link" : undefined}
      accessibilityLabel={`${n} ${label}`}
      onPress={() =>
        router.push({
          pathname: "/people/[list]",
          params: { list: to!, name: u.username },
        })
      }
      style={{ width: "33.3%", alignItems: "center", paddingVertical: 9 }}
    >
      <T style={{ fontFamily: SHOW, fontSize: 21, lineHeight: 27 }}>{n}</T>
      <T small dim>
        {label}
      </T>
    </Pressable>
  );
  return (
    <Page
      pad={false}
      onRefresh={pull}
      refreshing={refreshing}
      glow={[cols[0], cols[1] ?? cols[0], cols[2] ?? cols[0]]}
    >
      {tab_ && (
        <Top
          title="You"
          extra={
            <IconBtn
              name="pencil"
              label="Edit profile"
              onPress={() => router.push("/settings")}
            />
          }
        />
      )}
      <View
        style={{
          paddingHorizontal: 18,
          paddingTop: tab_ ? 16 : 0,
          gap: 12,
          alignItems: "center",
        }}
      >
        <Halo colours={cols}>
          <Face p={u} size={112} />
        </Halo>
        <View style={{ alignItems: "center", gap: 5 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <H style={{ textAlign: "center", flexShrink: 1 }}>{u.name}</H>
            {u.verified && <Tick size={26} />}
          </View>
          <T style={{ textAlign: "center" }}>
            <T bold>@{u.username}</T>
            {u.sample ? "  (sample account)" : ""}
          </T>
          {!!u.bio && <T style={{ textAlign: "center" }}>{u.bio}</T>}
        </View>
        {p.mine ? (
          !tab_ && (
            <Btn
              kind="ghost"
              icon="pencil"
              label="Edit profile"
              style={{ alignSelf: "center" }}
              onPress={() => router.push("/settings")}
            />
          )
        ) : p.blocked ? (
          <Btn
            label="Unblock"
            style={{ alignSelf: "center" }}
            onPress={async () => {
              await call("set_block", { username: u.username, on: false });
              await reload();
            }}
          />
        ) : (
          <View style={{ flexDirection: "row", gap: 10, alignSelf: "stretch" }}>
            <Btn
              kind={p.following ? "ghost" : "solid"}
              label={
                p.following
                  ? "Following"
                  : p.followsYou
                    ? "Follow back"
                    : "Follow"
              }
              style={{ flex: 1 }}
              onPress={async () => {
                await call("set_follow", {
                  username: u.username,
                  on: !p.following,
                });
                await reload();
              }}
            />
            <Btn
              kind="hot"
              label="Challenge"
              style={{ flex: 1 }}
              onPress={() =>
                router.push({ pathname: "/corner", params: { vs: u.username } })
              }
            />
          </View>
        )}
      </View>
      <View style={{ padding: 12, paddingTop: 18, gap: 12 }}>
        <Panel
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            paddingVertical: 10,
            paddingHorizontal: 8,
          }}
        >
          {num(p.stats.fits, p.stats.fits === 1 ? "fit" : "fits")}
          {num(
            p.followers,
            p.followers === 1 ? "follower" : "followers",
            "followers",
          )}
          {num(p.followingCount, "following", "following")}
          {num(
            `${p.stats.wins}–${losses}${p.stats.draws ? "–" + p.stats.draws : ""}`,
            "battles",
          )}
          {num(p.streak.current, "day streak")}
          {num(p.points, "points")}
        </Panel>
        {!p.blocked && (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Btn
              icon="pass"
              label="Passport"
              style={{ flex: 1 }}
              onPress={() =>
                router.push({
                  pathname: "/passport/[name]",
                  params: { name: u.username },
                })
              }
            />
            {p.mine && me?.role && (
              <Btn
                icon="flash"
                kind="hot"
                label="Team desk"
                style={{ flex: 1 }}
                onPress={() => router.push("/desk")}
              />
            )}
          </View>
        )}
        <Panel style={{ gap: 6 }}>
          <H size={22}>Style Score</H>
          <Gauge parts={score.pillars.map((x) => x.points / 250)}>
            <T
              accessibilityLabel={`Style Score ${score.total} out of 1,000`}
              style={{
                fontFamily: SHOW,
                fontSize: 60,
                lineHeight: 66,
                letterSpacing: -2,
              }}
            >
              {score.total}
            </T>
            <T bold>{score.level}</T>
          </Gauge>
          {score.next && (
            <T dim style={{ textAlign: "center" }}>
              {score.next.at - score.total} to go until {score.next.name}
            </T>
          )}
          <View style={{ marginTop: 8 }}>
            {score.pillars.map((x, i) => (
              <View key={x.name}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${x.name}, ${x.points} of 250`}
                  accessibilityState={{ expanded: openPillar === x.name }}
                  onPress={() => setOpen((o) => (o === x.name ? "" : x.name))}
                  style={[
                    st.pillar,
                    { borderColor: c.line, borderTopWidth: i ? 1 : 0 },
                  ]}
                >
                  <View
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      backgroundColor: PILLAR_COLOURS[i],
                    }}
                  />
                  <T style={{ flex: 1, fontWeight: "600" }}>{x.name}</T>
                  <T bold style={{ fontVariant: ["tabular-nums"] }}>
                    {x.points}
                  </T>
                  <View
                    style={{
                      transform: [
                        { rotate: openPillar === x.name ? "90deg" : "0deg" },
                      ],
                    }}
                  >
                    <Icon name="next" color={c.dim} size={18} />
                  </View>
                </Pressable>
                {openPillar === x.name && (
                  <View style={{ paddingBottom: 12 }}>
                    {x.parts.map((y) => (
                      <View
                        key={y.label}
                        style={{
                          flexDirection: "row",
                          gap: 10,
                          paddingVertical: 5,
                          paddingLeft: 26,
                        }}
                      >
                        <T small style={{ flex: 1 }}>
                          {y.label}
                        </T>
                        <T small dim>
                          {y.have} of {y.target}
                        </T>
                        <T small bold style={{ width: 54, textAlign: "right" }}>
                          {y.points}/{y.max}
                        </T>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ))}
          </View>
          {p.mine && next && (
            <View
              style={{
                backgroundColor: LILAC,
                borderRadius: 20,
                borderCurve: "continuous",
                padding: 14,
                marginTop: 6,
              }}
            >
              <T style={{ color: INK }}>
                <T bold style={{ color: INK }}>
                  Best next move:{" "}
                </T>
                {next.label.toLowerCase()} ({next.have} of {next.target}).
              </T>
            </View>
          )}
          <T small dim style={{ marginTop: 8 }}>
            Out of 1,000. Props from other people can only ever add 60, so
            popularity won’t carry a profile.
          </T>
        </Panel>
        <Panel style={{ gap: 16 }}>
          <H size={22}>Style mix</H>
          {p.dna.length ? (
            <Bars
              rows={p.dna.map((t) => ({
                label: t.tag,
                n: t.n,
                note: `${Math.round((t.n / sum) * 100)}%`,
              }))}
            />
          ) : (
            <T dim>Tag a fit and the mix shows up here.</T>
          )}
        </Panel>
        <Panel style={{ gap: 16 }}>
          <H size={22}>Why judges vote for {p.mine ? "you" : "them"}</H>
          {p.reasons.length ? (
            <Bars
              rows={p.reasons.map((r) => ({
                label: (REASONS as any)[r.reason],
                n: r.n,
                note: plural(r.n, "vote"),
              }))}
            />
          ) : (
            <T dim>No verdicts yet. They come from battles.</T>
          )}
        </Panel>
        <H size={22} style={{ paddingHorizontal: 6, paddingTop: 14 }}>
          Achievements
        </H>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -12 }}
          contentContainerStyle={{ paddingHorizontal: 12, gap: 10 }}
        >
          {[...(BADGES as any[])]
            .sort((x, y) => +!!p.badges[y[0]] - +!!p.badges[x[0]])
            .map(([code, title, how, key, need], i) => {
              const got = p.badges[code],
                n = Math.min(p.stats[key], need);
              return (
                <Panel
                  key={code}
                  style={{
                    width: 168,
                    gap: 12,
                    justifyContent: "space-between",
                  }}
                >
                  <Ring
                    size={66}
                    value={got ? 1 : n / need}
                    color={PILLAR_COLOURS[i % 4]}
                  >
                    {got ? (
                      <View
                        style={[
                          s.mid,
                          {
                            width: 44,
                            height: 44,
                            borderRadius: 22,
                            backgroundColor: PILLAR_COLOURS[i % 4],
                          },
                        ]}
                      >
                        <Icon name="check" color={INK} w={3} />
                      </View>
                    ) : (
                      <T small bold>
                        {n}/{need}
                      </T>
                    )}
                  </Ring>
                  <View style={{ gap: 2 }}>
                    <T bold>{title}</T>
                    <T small dim>
                      {how}
                    </T>
                  </View>
                  <T small dim>
                    {got ? `Unlocked ${ago(got)}` : "Not yet"}
                  </T>
                </Panel>
              );
            })}
        </ScrollView>
      </View>
      <View style={{ paddingHorizontal: 12, paddingTop: 14, gap: 16 }}>
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            ["fits", "Fits"],
            ...(p.saved ? [["saved", "Saved"] as [Tab, string]] : []),
            ["shelf", "Collections"],
            ["battles", "Battles"],
          ]}
        />
        {tab === "shelf" ? (
          <Shelf list={shelf ?? []} mine={p.mine} />
        ) : tab === "battles" ? (
          p.battles.length ? (
            p.battles.map((b) => <Duel key={b.id} battle={b} />)
          ) : (
            <Empty text="No battles yet." />
          )
        ) : tab === "saved" ? (
          p.saved?.length ? (
            <Grid fits={p.saved} />
          ) : (
            <Empty text="Save fits you like and they’ll wait for you here. Only you can see them." />
          )
        ) : p.fits.length ? (
          <Grid fits={p.fits} />
        ) : p.mine ? (
          <Empty
            text="Your gallery is empty."
            action="Post your first fit"
            to="/post"
          />
        ) : (
          <Empty text="Nothing to see here yet." />
        )}
        {!p.mine && !p.blocked && (
          <Btn kind="ghost" label={`Block ${u.username}`} onPress={block} />
        )}
      </View>
    </Page>
  );
}
const st = StyleSheet.create({
  pillar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 50,
  },
});

const arc = (r: number, from: number, to: number, cx: number, cy: number) => {
  const at = (d: number) =>
    `${cx + r * Math.cos((d * Math.PI) / 180)} ${cy + r * Math.sin((d * Math.PI) / 180)}`;
  return `M${at(from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}`;
};
/** The wearer's colours as a ring around their picture. */
function Halo({
  colours,
  children,
}: {
  colours: string[];
  children: ReactNode;
}) {
  const n = colours.length,
    step = 360 / n,
    gap = n > 1 ? 13 : 0.1;
  return (
    <View
      accessible
      accessibilityLabel={`${n} colours worn most`}
      style={[s.mid, { width: 140, height: 140 }]}
    >
      <Svg width={140} height={140} style={StyleSheet.absoluteFill}>
        {colours.map((x, i) => (
          <Path
            key={i}
            d={arc(
              65,
              i * step - 90 + gap / 2,
              (i + 1) * step - 90 - gap / 2,
              70,
              70,
            )}
            stroke={x}
            strokeWidth={7}
            strokeLinecap="round"
            fill="none"
          />
        ))}
      </Svg>
      {children}
    </View>
  );
}
/** Four arcs, one for each part of the Style Score, filling up side by side. */
function Gauge({ parts, children }: { parts: number[]; children: ReactNode }) {
  const c = useTheme(),
    from = 158,
    span = 224 / parts.length,
    gap = 11;
  return (
    <View style={{ alignItems: "center" }}>
      <Svg width={270} height={196} viewBox="0 0 270 196">
        {parts.map((v, i) => {
          const a = from + i * span + gap / 2,
            len = span - gap;
          return [
            <Path
              key={"t" + i}
              d={arc(118, a, a + len, 135, 134)}
              stroke={c.soft}
              strokeWidth={18}
              strokeLinecap="round"
              fill="none"
            />,
            v > 0 && (
              <Path
                key={i}
                d={arc(
                  118,
                  a,
                  a + Math.max(0.5, len * Math.min(1, v)),
                  135,
                  134,
                )}
                stroke={PILLAR_COLOURS[i]}
                strokeWidth={18}
                strokeLinecap="round"
                fill="none"
              />
            ),
          ];
        })}
      </Svg>
      <View style={{ position: "absolute", bottom: 24, alignItems: "center" }}>
        {children}
      </View>
    </View>
  );
}

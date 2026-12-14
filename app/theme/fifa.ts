export const FIFA_ART = {
  messi:
    "https://images.unsplash.com/photo-1522770179533-24471fcdba45?q=80&w=1600&auto=format&fit=crop",
  ball: "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?q=80&w=735&auto=format&fit=crop",
  skills:
    "https://plus.unsplash.com/premium_photo-1684713510655-e6e31536168d?q=80&w=1170&auto=format&fit=crop",
  totw: "https://images.unsplash.com/photo-1527871369852-eb58cb2b54e2?q=80&w=1331&auto=format&fit=crop",
  crest: "https://upload.wikimedia.org/wikipedia/commons/e/ec/Soccer_ball.svg",
  grass: "/FifaBackground.png",
} as const;

export const FIFA_COLORS = {
  gold1: "#F6C945",
  gold2: "#FF9F1A",
  panel: "#141820",
  panelDim: "#10151B",
  line: "#2A303A",
  text: "#ECEFF4",
  sub: "#9AA3B2",
  danger: "#FF6B6B",
  success: "#5BD39A",
} as const;

export type FifaNavId =
  | "home"
  | "play"
  | "modes"
  | "profile"
  | "login"
  | "signup";

export const FIFA_NAV: { id: FifaNavId; label: string; href: string }[] = [
  { id: "home", label: "HOME", href: "/" },
  { id: "play", label: "PLAY", href: "/dashboard?mode=create" },
  { id: "modes", label: "MODES", href: "/modes" },
  { id: "profile", label: "PROFILE", href: "/profile" },
  { id: "login", label: "LOGIN", href: "/login" },
  { id: "signup", label: "SIGN UP", href: "/signup" },
];

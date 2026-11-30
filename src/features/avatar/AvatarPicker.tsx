import { VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import { cn } from "cn";
import { Menu, UserRound, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  AmbientLight,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { Button } from "@/components/ui/button.tsx";

export interface AvatarOption {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly thumbnailUrl?: string;
}

/** All available avatars, in display order. */
export const AVATARS: ReadonlyArray<AvatarOption> = [
  {
    id: "sample",
    label: "Default",
    url: "/avatars/sample.vrm",
    thumbnailUrl: "/avatars/thumbs/sample.png",
  },
  {
    id: "woman-india",
    label: "Indian Woman",
    url: "/avatars/woman india.vrm",
    thumbnailUrl: "/avatars/thumbs/woman-india.png",
  },
  {
    id: "coat-woman",
    label: "Woman (Coat)",
    url: "/avatars/coat_woman.vrm",
    thumbnailUrl: "/avatars/thumbs/coat-woman.png",
  },
  {
    id: "coat-man",
    label: "Man (Coat)",
    url: "/avatars/coat_man.vrm",
    thumbnailUrl: "/avatars/thumbs/coat-man.png",
  },
  {
    id: "student-male",
    label: "Student",
    url: "/avatars/student male.vrm",
    thumbnailUrl: "/avatars/thumbs/student-male.png",
  },
  {
    id: "boy",
    label: "Boy",
    url: "/avatars/boy.vrm",
  },
  {
    id: "normal-guy",
    label: "Casual Guy",
    url: "/avatars/normal_guy.vrm",
  },
];

const firstAvatar = AVATARS[0];

if (firstAvatar === undefined) {
  throw new Error("AVATARS list must not be empty");
}

export const DEFAULT_AVATAR_URL = firstAvatar.url;

// ─── offscreen face snapshot fallback (for VRMs without an embedded thumbnail) ──

const snapshotCache = new Map<string, Promise<string>>();

function renderFaceSnapshot(url: string): Promise<string> {
  const cached = snapshotCache.get(url);

  if (cached !== undefined) {
    return cached;
  }

  const promise = new Promise<string>((resolve, reject) => {
    const loader = new GLTFLoader();

    loader.register((parser) => new VRMLoaderPlugin(parser));
    loader.load(
      url,
      (gltf) => {
        const candidate: unknown = gltf.userData.vrm;

        // oxlint-disable-next-line @nkzw/no-instanceof -- VRMLoaderPlugin stores an instance of this exact VRM class.
        if (!(candidate instanceof VRM)) {
          reject(new TypeError("Not a VRM"));

          return;
        }

        VRMUtils.rotateVRM0(candidate);
        candidate.scene.updateMatrixWorld(true);

        const head = candidate.humanoid.getNormalizedBoneNode("head");
        const headY = head ? head.getWorldPosition(new Vector3()).y : 1.4;

        const size = 256;
        const renderer = new WebGLRenderer({ antialias: true, alpha: true });

        renderer.setSize(size, size);
        renderer.setPixelRatio(1);

        const scene = new Scene();

        scene.add(new AmbientLight(0xff_ff_ff, 1.1));
        const keyLight = new DirectionalLight(0xff_ff_ff, 1.6);

        keyLight.position.set(1, 2, 2);
        scene.add(keyLight);
        scene.add(candidate.scene);

        const camera = new PerspectiveCamera(24, 1, 0.1, 20);

        camera.position.set(0, headY + 0.04, 0.82);
        camera.lookAt(0, headY + 0.02, 0);

        renderer.render(scene, camera);
        const dataUrl = renderer.domElement.toDataURL("image/png");

        VRMUtils.deepDispose(candidate.scene);
        renderer.dispose();
        resolve(dataUrl);
      },
      undefined,
      (error) => {
        snapshotCache.delete(url);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });

  snapshotCache.set(url, promise);

  return promise;
}

function useAvatarFace(avatar: AvatarOption): string | null {
  const [renderedSrc, setRenderedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (avatar.thumbnailUrl !== undefined) {
      return;
    }

    let cancelled = false;

    void renderFaceSnapshot(avatar.url).then(
      (dataUrl) => {
        if (!cancelled) {
          setRenderedSrc(dataUrl);
        }
      },
      () => {
        // Fallback icon stays visible if snapshot fails.
      },
    );

    return () => {
      cancelled = true;
    };
  }, [avatar.thumbnailUrl, avatar.url]);

  return avatar.thumbnailUrl ?? renderedSrc;
}

// ─── picker card ─────────────────────────────────────────────────────────────

interface AvatarCardProps {
  readonly avatar: AvatarOption;
  readonly selected: boolean;
  readonly onSelect: () => void;
}

function AvatarCard({ avatar, selected, onSelect }: AvatarCardProps) {
  const faceSrc = useAvatarFace(avatar);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`Use ${avatar.label} avatar`}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        selected
          ? "border-primary bg-primary/5 shadow-sm"
          : "border-transparent hover:border-border hover:bg-muted/60",
      )}
    >
      <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
        {faceSrc === null ? (
          <div className="grid size-full place-items-center text-muted-foreground">
            <UserRound className="size-6 opacity-60" />
          </div>
        ) : (
          <img
            src={faceSrc}
            alt={avatar.label}
            className="size-full object-cover object-top"
            loading="lazy"
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{avatar.label}</p>
        {selected ? <p className="text-xs text-primary">Active</p> : null}
      </div>
    </button>
  );
}

// ─── burger trigger + left scrollable drawer ─────────────────────────────────

interface AvatarPickerProps {
  readonly selectedUrl: string;
  readonly onSelect: (url: string) => void;
}

export function AvatarPicker({ selectedUrl, onSelect }: AvatarPickerProps) {
  const [open, setOpen] = useState(false);
  const current = AVATARS.find((avatar) => avatar.url === selectedUrl) ?? firstAvatar;

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Open avatar menu"
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
        }}
        className="gap-2 rounded-full border-white/15 bg-white/[0.06] px-3.5 backdrop-blur-md hover:bg-white/10"
      >
        <Menu className="size-4" />
        <span>{current.label}</span>
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 flex">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => {
              setOpen(false);
            }}
          />
          <aside
            aria-label="Avatar selection"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-white/10 bg-neutral-950/90 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Choose avatar</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close avatar menu"
                onClick={() => {
                  setOpen(false);
                }}
              >
                <X className="size-4" />
              </Button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-3">
              {AVATARS.map((avatar) => (
                <AvatarCard
                  key={avatar.id}
                  avatar={avatar}
                  selected={selectedUrl === avatar.url}
                  onSelect={() => {
                    onSelect(avatar.url);
                    setOpen(false);
                  }}
                />
              ))}
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}

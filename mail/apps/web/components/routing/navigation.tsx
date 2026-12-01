import {
  createContext,
  forwardRef,
  useContext,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";

export type AppRouter = {
  push: (href: string, options?: { scroll?: boolean }) => void | Promise<void>;
  replace: (href: string, options?: { scroll?: boolean }) => void | Promise<void>;
  refresh: () => void | Promise<void>;
  preload: (href: string) => void | Promise<void>;
  invalidateMailAccount: (accountId: string) => void | Promise<void>;
  /**
   * Refetches the account's cached mail in the background without reloading
   * routes, so the open views stay mounted.
   */
  refreshMailData: (accountId: string) => void | Promise<void>;
};

type NavigationValue = {
  pathname: string;
  router: AppRouter;
};

const NavigationContext = createContext<NavigationValue | null>(null);

export function NavigationProvider({
  children,
  pathname,
  router,
}: NavigationValue & { children: ReactNode }) {
  return (
    <NavigationContext.Provider value={{ pathname, router }}>
      {children}
    </NavigationContext.Provider>
  );
}

function useNavigation() {
  const value = useContext(NavigationContext);
  if (!value) {
    throw new Error("Mail navigation must be rendered inside NavigationProvider.");
  }
  return value;
}

export function useRouter() {
  return useNavigation().router;
}

export function usePathname() {
  return useNavigation().pathname;
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  prefetch?: boolean;
};

function shouldNavigate(event: MouseEvent<HTMLAnchorElement>) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    !event.currentTarget.hasAttribute("download") &&
    (!event.currentTarget.target || event.currentTarget.target === "_self")
  );
}

const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { href, onClick, onFocus, onMouseEnter, prefetch = true, ...props },
  ref,
) {
  const router = useRouter();

  const preload = () => {
    if (prefetch && href.startsWith("/")) void router.preload(href);
  };

  return (
    <a
      ref={ref}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (!shouldNavigate(event) || !href.startsWith("/")) return;
        event.preventDefault();
        void router.push(href);
      }}
      onFocus={(event) => {
        onFocus?.(event);
        preload();
      }}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        preload();
      }}
      {...props}
    />
  );
});

export default Link;

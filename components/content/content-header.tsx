import { Button } from "@/components/ui/button"
import { BookOpen, LogOut } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import Link from "next/link"
import type { SessionUser } from "@/lib/auth"

interface ContentHeaderProps {
  user: SessionUser | null
  title: string
}

export function ContentHeader({ user, title }: ContentHeaderProps) {
  const membershipLabels = {
    free: "Gratis",
    paket_a: "Paket A",
    paket_b: "Paket B",
    paket_c: "Paket C",
  }

  return (
    <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 px-4">
      <div className="container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
        <Link href="/" className="flex items-center space-x-2">
          <BookOpen className="h-6 w-6 text-primary" />
          <span className="text-xl font-bold">ContentHub</span>
        </Link>

        {user && (
          <nav aria-label="Navigasi konten" className="order-last flex w-full items-center gap-5 overflow-x-auto pb-1 md:order-none md:w-auto">
            <Link href="/articles" className="text-sm font-medium hover:text-primary transition-colors">
              Artikel
            </Link>
            <Link href="/videos" className="text-sm font-medium hover:text-primary transition-colors">
              Video
            </Link>
            <Link href="/membership" className="text-sm font-medium hover:text-primary transition-colors">
              Membership
            </Link>
            <Link href="/editorial" className="text-sm font-medium hover:text-primary transition-colors">
              Studio
            </Link>
            <Link href="/library" className="text-sm font-medium hover:text-primary transition-colors">
              Tersimpan
            </Link>
          </nav>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {user ? (
            <>
              <Badge variant="secondary">{membershipLabels[user.membership_type]}</Badge>
              <Button variant="ghost" size="sm" asChild><Link href="/dashboard">Dashboard</Link></Button>
              <form action="/api/auth/logout" method="POST">
                <Button variant="ghost" size="sm" type="submit">
                  <LogOut className="h-4 w-4 mr-2" />
                  Keluar
                </Button>
              </form>
            </>
          ) : (
            <>
              <Button variant="ghost" asChild>
                <Link href="/login">Masuk</Link>
              </Button>
              <Button asChild>
                <Link href="/register">Daftar</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

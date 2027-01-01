import { Link } from "react-router"
import { Star } from "lucide-react"
import { TimeAgo } from "@/components/TimeAgo"
import { api } from "@/lib/api"
import { useQuery } from "@/hooks/useQuery"

/** The newest thing a guest said, with the average beside it. Nothing is shown until someone has rated. */
export function LatestFeedback({ restaurantSlug }: { restaurantSlug: string }) {
  const { data } = useQuery(() => api.restaurants.getFeedback(restaurantSlug), restaurantSlug)
  const latest = data?.recentReviews?.find((r) => r.comment) ?? data?.recentReviews?.[0]
  if (!data || !latest) return null
  return (
    <section className="rounded-3xl bg-surface-low p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-heading text-xl font-semibold leading-[26px]">Latest feedback</h2>
        <Link to="/admin/feedback" className="text-[15px] font-semibold text-leaf underline-offset-4 hover:underline">See all</Link>
      </div>
      <p className="mt-3 flex items-center gap-2 font-heading text-[22px] font-semibold leading-7"><Star aria-hidden className="h-5 w-5 fill-haldi text-haldi" /> {latest.rating} of 5</p>
      {latest.comment && <p className="mt-1 text-base leading-6">“{latest.comment}”</p>}
      <p className="mt-1 text-sm leading-5 text-ink-2">{latest.tableNumber ? `${latest.tableNumber}, ` : ""}<TimeAgo value={latest.createdAt} />. Average {Number(data.averageRating).toFixed(1)} from {data.totalCount} rating{data.totalCount === 1 ? "" : "s"}.</p>
    </section>
  )
}

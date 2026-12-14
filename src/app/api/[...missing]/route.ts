import { fail } from '@/lib/server/respond'

export const dynamic = 'force-dynamic'

const missing = () => fail(404, 'no such api route')
export { missing as GET, missing as POST, missing as PUT, missing as PATCH, missing as DELETE }

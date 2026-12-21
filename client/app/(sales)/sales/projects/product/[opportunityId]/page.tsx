import { ProductSalePage } from "@/components/sales/projects/product-sale-page"

export default async function Page({ params }: { params: Promise<{ opportunityId: string }> }) {
  return <ProductSalePage opportunityId={(await params).opportunityId} />
}

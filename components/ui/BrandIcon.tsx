import Image from "next/image";
import type { ReactElement } from "react";
import { brandIcons, type BrandIconName, type CompactIconName } from "@/lib/constants/brand-icons";

type BrandIconProps = {
    size: number;
    className?: string;
} & (
    | { variant: "brand"; name: BrandIconName }
    | { variant: "compact"; name: CompactIconName }
);

export function BrandIcon(props: BrandIconProps): ReactElement {
    const { size, className } = props;

    if (props.variant === "compact") {
        return (
            <span
                aria-hidden="true"
                className={`inline-block shrink-0 bg-current mask-contain mask-center mask-no-repeat forced-color-adjust-none ${className ?? ""}`}
                style={{ width: size, height: size, maskImage: `url(${brandIcons.compact[props.name]})` }}
            />
        );
    }

    return (
        <Image
            aria-hidden="true"
            alt=""
            src={brandIcons.brand[props.name]}
            width={size}
            height={size}
            unoptimized
            className={`shrink-0 ${className ?? ""}`}
        />
    );
}

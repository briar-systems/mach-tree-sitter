// the comptime intrinsics, in the order of the compiler's registry
// (src/front/comptime/intrinsic.mach), checked by script/mach-conformance.js
// against the pinned mach release
export const INTRINSICS = [
    "size_of",
    "align_of",
    "offset_of",
    "length_of",
    "type_id",
    "type_name",
    "is_record",
    "is_union",
    "is_tag",
    "is_pointer",
    "is_secret",
    "holds_secret",
    "is_integer",
    "is_float",
    "type_of",
    "pointee_of",
    "discriminant_of",
    "fields",
    "cases",
    "error",
    "zeroize",
];

// the intrinsics whose first operand is a type, read with the type grammar
export const TYPE_OPERAND_INTRINSICS = [
    "size_of",
    "align_of",
    "offset_of",
    "length_of",
    "type_id",
    "type_name",
    "is_record",
    "is_union",
    "is_tag",
    "is_pointer",
    "is_secret",
    "holds_secret",
    "is_integer",
    "is_float",
    "fields",
    "cases",
];

// the type constructors, written where a type is expected
export const TYPE_CONSTRUCTORS = ["pointee_of", "discriminant_of"];

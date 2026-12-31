import { getProductOptionGroups, getProductSizeOptions } from "../utils/productOptions";

const ProductChoices = ({ product, size, selectedOptions, onSizeChange, onOptionChange, className = "" }) => {
  const sizeOptions = getProductSizeOptions(product);
  const optionGroups = getProductOptionGroups(product);

  if (!sizeOptions.length && !optionGroups.length) return null;

  return (
    <div className={`space-y-3 ${className}`}>
      {sizeOptions.length > 0 && (
        <label className="block text-sm font-medium text-gray-700">
          Size
          <select
            value={size || ""}
            onChange={(event) => onSizeChange(event.target.value)}
            aria-label={`Size for ${product.name}`}
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
          >
            <option value="">Choose a size</option>
            {sizeOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
      )}
      {optionGroups.map((group) => (
        <label key={group.name} className="block text-sm font-medium text-gray-700">
          {group.name}
          <select
            value={selectedOptions?.[group.name] || ""}
            onChange={(event) => onOptionChange(group.name, event.target.value)}
            aria-label={`${group.name} for ${product.name}`}
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
          >
            <option value="">Choose {group.name.toLocaleLowerCase()}</option>
            {group.values.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
      ))}
    </div>
  );
};

export default ProductChoices;

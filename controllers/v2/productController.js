import {
    ProductV2,
    CategoryV2,
    InventoryV2,
    SizeV2,
    ColorV2,
    ProductImageV2,
    SizeChartV2,
    OrderItemV2
} from '../../models/v2/index.js';
import { Op } from 'sequelize';
import sequelize from '../../config/database.js';
import { parseExcel, validateRequiredColumns, generateExcelTemplate } from '../../services/excelService.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootPath = path.join(__dirname, '..', '..');

/* ============================
   BULK UPLOAD TEMPLATE
============================ */
export const getProductTemplate = (req, res) => {
    const headers = ['Name', 'Category', 'SKU', 'Price', 'Description', 'Size', 'Color', 'Stock'];
    const sampleData = [];

    const buffer = generateExcelTemplate(headers, sampleData);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=products_template.xlsx');
    res.send(buffer);
};

// GET /products - List with filters
export const getProducts = async (req, res, next) => {
    try {
        let { category_id, size_id, color_id, min_price, max_price, page = 1, limit = 10, search, status, category } = req.query;

        // Safety Guard: Ignore search if length < 3
        if (search && search.trim().length < 3) {
            search = undefined;
        }
        const offset = (page - 1) * limit;

        const whereClause = {};

        // Normalize Status
        const safeStatus = (status || '').toString().trim().toLowerCase();

        // Status Filter Logic
        if (safeStatus === 'all') {
            // No filter on is_active (returns both active and inactive)
            delete whereClause.is_active;
        } else if (['inactive', 'false', '0'].includes(safeStatus)) {
            whereClause.is_active = false;
        } else {
            // Default to active only (matches 'active', 'true', '1', or undefined)
            whereClause.is_active = true;
        }

        // Unit Filter removed - all products visible to all users

        const includeInventory = {
            model: InventoryV2,
            as: 'variants',
            required: false,
            where: {},
            include: [
                { model: SizeV2, as: 'size' },
                { model: ColorV2, as: 'color' }
            ]
        };

        // Search
        if (search) {
            whereClause[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { description: { [Op.like]: `%${search}%` } },
                { slug: { [Op.like]: `%${search}%` } }
            ];
        }

        // Category Filter Logic
        const categoryWhere = {};
        if (category_id) {
            categoryWhere.id = category_id;
        }
        if (category) {
            const lowerCat = category.toLowerCase();
            if (['men', 'women', 'kids', 'unisex'].includes(lowerCat)) {
                categoryWhere.gender = { [Op.like]: category };
            } else {
                categoryWhere.slug = category;
            }
        }

        // Filter by Price Range
        if (min_price || max_price) {
            whereClause.base_price = {};
            if (min_price) whereClause.base_price[Op.gte] = min_price;
            if (max_price) whereClause.base_price[Op.lte] = max_price;
        }

        // Filter by Size/Color (Requires joining Inventory)
        if (size_id) {
            includeInventory.required = true;
            includeInventory.where.size_id = size_id;
        }
        if (color_id) {
            includeInventory.required = true;
            includeInventory.where.color_id = color_id;
        }

        const { count, rows } = await ProductV2.findAndCountAll({
            where: whereClause,
            attributes: { exclude: ['image'] },
            include: [
                {
                    model: CategoryV2,
                    as: 'category',
                    attributes: ['id', 'name', 'slug', 'gender'],
                    where: Object.keys(categoryWhere).length > 0 ? categoryWhere : undefined,
                    required: Object.keys(categoryWhere).length > 0 // Inner join if filtering by category
                },
                {
                    model: ProductImageV2,
                    as: 'images',
                    required: false
                },
                includeInventory
            ],
            distinct: true,
            limit: parseInt(limit),
            offset: parseInt(offset),
            order: [['createdAt', 'DESC']]
        });

        res.json({
            success: true,
            total: count,
            totalPages: Math.ceil(count / limit),
            currentPage: parseInt(page),
            products: rows
        });
    } catch (error) {
        next(error);
    }
};

// GET /products/:id - Detail view
export const getProductById = async (req, res, next) => {
    try {
        const { id } = req.params;

        const product = await ProductV2.findOne({
            where: { id },
            attributes: { exclude: ['image'] },
            include: [
                {
                    model: CategoryV2,
                    as: 'category',
                    include: [{
                        model: SizeChartV2,
                        as: 'size_chart'
                    }]
                },
                {
                    model: ProductImageV2,
                    as: 'images'
                },
                {
                    model: InventoryV2,
                    as: 'variants',
                    include: [
                        { model: SizeV2, as: 'size' },
                        { model: ColorV2, as: 'color' }
                    ]
                }
            ]
        });

        if (!product) {
            return res.status(404).json({ success: false, message: 'Product not found' });
        }

        res.json({
            success: true,
            product: product
        });
    } catch (error) {
        next(error);
    }
};

// POST /products - Create Product
export const createProduct = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        let {
            name,
            description,
            category_id,
            unit_id,
            is_active,
            base_price,
            slug,
            image,
            images,
            variants
        } = req.body;

        console.log('DEBUG V2 CREATE:', {
            hasFile: !!req.file,
            imageType: typeof image,
            imageVal: image,
            body: req.body
        });

        // Helper to validate and format price
        const validatePrice = (value, fieldName) => {
            if (value === undefined || value === null || value === '') return null;
            const num = Number(value);
            if (isNaN(num)) throw new Error(`Invalid price format for ${fieldName}: ${value}`);
            if (!/^\d+(\.\d{1,2})?$/.test(num.toString())) {
                const str = num.toString();
                if (str.includes('.') && str.split('.')[1].length > 2) {
                    throw new Error(`Price for ${fieldName} must have at most 2 decimal places: ${value}`);
                }
            }
            return num;
        };

        const validatedBasePrice = validatePrice(base_price, 'base_price');

        // Parse JSON strings if necessary
        if (typeof images === 'string') {
            try { images = JSON.parse(images); } catch (e) { console.error('Error parsing images JSON:', e); images = []; }
        }
        if (typeof variants === 'string') {
            try { variants = JSON.parse(variants); } catch (e) { console.error('Error parsing variants JSON:', e); variants = []; }
        }

        // Validate Variant Prices
        if (Array.isArray(variants)) {
            variants.forEach((v, i) => {
                if (v.price !== undefined) {
                    v.price = validatePrice(v.price, `variant[${i}]`);
                }
            });
        }

        const mainFiles = req.files?.['image'] || [];
        // Support both 'images' and 'images[]' (legacy/framework compatibility)
        const galleryFiles = [
            ...(req.files?.['images'] || []),
            ...(req.files?.['images[]'] || [])
        ];

        // Logic to determine primary image path
        let imagePath = null;
        if (mainFiles.length > 0) {
            imagePath = `/uploads/products/${mainFiles[0].filename}`;
        } else if (galleryFiles.length > 0) {
            // Fallback: If no main file, use first gallery file as thumbnail
            imagePath = `/uploads/products/${galleryFiles[0].filename}`;
        } else if (typeof image === 'string') {
            imagePath = image;
        }

        // Ensure unique slug
        let uniqueSlug = slug;
        let counter = 1;
        while (await ProductV2.count({ where: { slug: uniqueSlug }, transaction: t })) {
            uniqueSlug = `${slug}-${counter}`;
            counter++;
        }

        // Resolve Unit ID
        const resolvedUnitId = (unit_id === null || unit_id === undefined || unit_id === '') ? 1 : unit_id;

        const product = await ProductV2.create({
            name,
            description,
            category_id,
            unit_id: resolvedUnitId,
            base_price: validatedBasePrice,
            slug: uniqueSlug,
            image: imagePath,
            is_active: is_active !== undefined ? is_active : true
        }, { transaction: t });

        // UNIFIED IMAGE HANDLING
        // Combine all file sources into one list to process them cleanly
        const allNewImages = [];

        // 1. Main Files (Priority)
        if (mainFiles.length > 0) {
            mainFiles.forEach(f => allNewImages.push({
                url: `/uploads/products/${f.filename}`,
                source: 'main'
            }));
        }

        // 2. Gallery Files
        if (galleryFiles.length > 0) {
            galleryFiles.forEach(f => allNewImages.push({
                url: `/uploads/products/${f.filename}`,
                source: 'gallery'
            }));
        }

        // 3. Process All Uploads
        if (allNewImages.length > 0) {
            const imagePromises = allNewImages.map((imgObj, index) => {
                // First image in the combined list is primary, UNLESS body images override this?
                // For creation, we assume the first uploaded main file is primary.
                // If no main file, first gallery file.
                const isPrimary = index === 0;

                return ProductImageV2.create({
                    product_id: product.id,
                    url: imgObj.url,
                    is_primary: isPrimary
                }, { transaction: t });
            });
            await Promise.all(imagePromises);
        }

        // 3. Handle Body Images (e.g., external URLs or existing)
        if (Array.isArray(images) && images.length > 0) {
            const validImages = images.filter(img => img && img.url && typeof img.url === 'string' && img.url.trim() !== '');
            if (validImages.length > 0) {
                const imagePromises = validImages.map(img => ProductImageV2.create({
                    product_id: product.id,
                    url: img.url,
                    is_primary: img.is_primary || false
                }, { transaction: t }));
                await Promise.all(imagePromises);
            }
        }

        // 4. Handle Variants
        if (Array.isArray(variants) && variants.length > 0) {
            variants.forEach((v, index) => {
                if (!v.size_id) throw new Error(`Variant at index ${index} is missing 'size_id'.`);
                if (!v.color_id) throw new Error(`Variant at index ${index} is missing 'color_id'.`);
            });

            const variantPromises = variants.map(v => InventoryV2.create({
                product_id: product.id,
                size_id: v.size_id,
                color_id: v.color_id,
                stock: v.stock || 0,
                price: v.price || validatedBasePrice
            }, { transaction: t }));
            await Promise.all(variantPromises);
        }

        await t.commit();
        res.status(201).json({ success: true, message: 'Product created successfully', product_id: product.id });

    } catch (error) {
        if (t) await t.rollback();
        next(error);
    }
};

// // PUT /products/:id - Update Product
// export const updateProduct = async (req, res, next) => {
//     const t = await sequelize.transaction(); // Start transaction for update
//     try {
//         const { id } = req.params;
//         let {
//             name,
//             description,
//             category_id,
//             unit_id,
//             is_active,
//             base_price,
//             slug,
//             image,
//             images,
//             variants
//         } = req.body;

//         // Helper to validate and format price (duplicated for safety in this scope)
//         const validatePrice = (value, fieldName) => {
//             if (value === undefined || value === null || value === '') return null;
//             const num = Number(value);
//             if (isNaN(num)) throw new Error(`Invalid price format for ${fieldName}: ${value}`);
//             const str = num.toString();
//             if (str.includes('.') && str.split('.')[1].length > 2) {
//                 throw new Error(`Price for ${fieldName} must have at most 2 decimal places: ${value}`);
//             }
//             return num;
//         };

//         let validatedBasePrice = base_price;
//         if (base_price !== undefined) {
//             validatedBasePrice = validatePrice(base_price, 'base_price');
//         }

//         // Parse JSON strings if necessary
//         if (typeof images === 'string') {
//             try { images = JSON.parse(images); } catch (e) { console.error('Error parsing images JSON:', e); images = []; }
//         }
//         if (typeof variants === 'string') {
//             try { variants = JSON.parse(variants); } catch (e) { console.error('Error parsing variants JSON:', e); variants = []; }
//         }

//         // Validate Variant Prices
//         if (Array.isArray(variants)) {
//             variants.forEach((v, i) => {
//                 if (v.price !== undefined) {
//                     v.price = validatePrice(v.price, `variant[${i}]`);
//                 }
//             });
//         }

//         const product = await ProductV2.findByPk(id);
//         if (!product) {
//             await t.rollback();
//             return res.status(404).json({ success: false, message: 'Product not found' });
//         }

//         const mainFiles = req.files?.['image'] || [];
//         // Support both 'images' and 'images[]'
//         const galleryFiles = [
//             ...(req.files?.['images'] || []),
//             ...(req.files?.['images[]'] || [])
//         ];

//         // Logic to determine primary image path
//         let imagePath = null;
//         if (mainFiles.length > 0) {
//             imagePath = `/uploads/products/${mainFiles[0].filename}`;
//         }

//         const updateData = {
//             name,
//             description,
//             category_id,
//             unit_id,
//             base_price: validatedBasePrice,
//             slug
//         };

//         // Update active status if provided
//         if (is_active !== undefined) {
//             updateData.is_active = is_active;
//         }

//         if (imagePath) updateData.image = imagePath;
//         if (typeof image === 'string' && mainFiles.length === 0) updateData.image = image; // Allow clearing or setting via body if no file is uploaded and valid string provided

//         await product.update(updateData, { transaction: t });

//         // CORRECTION: Logic to merge body images and uploaded files
//         // 1. Gather all new file uploads
//         const newUploadedImages = [];

//         mainFiles.forEach((file, index) => {
//             newUploadedImages.push({
//                 url: `/uploads/products/${file.filename}`,
//                 is_primary: index === 0 // Assume first main file is primary
//             });
//         });

//         galleryFiles.forEach(file => {
//             newUploadedImages.push({
//                 url: `/uploads/products/${file.filename}`,
//                 is_primary: false
//             });
//         });

//         // 2. Determine Strategy: Replace (Sync) or Append
//         // If 'images' is in body (as array), client is dictating the full state => Sync (delete missing)
//         // If 'images' is NOT in body, client is just patching => Append new files, keep old

//         const isSyncOperation = Array.isArray(images);

//         if (isSyncOperation || newUploadedImages.length > 0) {
//             const existingImages = await ProductImageV2.findAll({ where: { product_id: id }, transaction: t });

//             // A. Prepare "Desired State" List
//             let desiredImages = [];

//             if (isSyncOperation) {
//                 // Start with what client sent in body
//                 images.forEach(img => {
//                     if (img && img.url && typeof img.url === 'string' && img.url.trim() !== '') {
//                         desiredImages.push(img);
//                     }
//                 });
//                 // Add new uploads to this desired state
//                 // Note: If client sent an existing URL in 'images' AND uploaded it again? Unlikely.
//                 desiredImages = [...desiredImages, ...newUploadedImages];
//             } else {
//                 // Append Mode: Keep all existing + Add new uploads
//                 // We convert existing DB records to the "desired" format to simplify processing below
//                 existingImages.forEach(img => {
//                     desiredImages.push({
//                         url: img.url,
//                         is_primary: img.is_primary
//                     });
//                 });
//                 desiredImages = [...desiredImages, ...newUploadedImages];
//             }

//             // B. Deletion Logic (Only applicable if Sync Operation or implicit cleanup/dedupe)
//             // If Append Mode, we effectively kept all existing in 'desiredImages', so they won't be deleted.
//             // But we still run the diff logic to handle accidental duplicates or if Sync removed some.

//             const desiredUrls = desiredImages.map(img => img.url);

//             // Delete images that are in DB but NOT in desired list
//             // (In Append mode, desiredUrls includes all existingUrls, so nothing deleted)
//             const imagesToDelete = existingImages.filter(dbImg => !desiredUrls.includes(dbImg.url));
//             if (imagesToDelete.length > 0) {
//                 await ProductImageV2.destroy({
//                     where: {
//                         product_id: id,
//                         url: imagesToDelete.map(i => i.url)
//                     },
//                     transaction: t
//                 });
//             }

//             // C. Creation / Update Logic
//             for (const img of desiredImages) {
//                 const existing = existingImages.find(e => e.url === img.url);
//                 if (existing) {
//                     // Update Attributes (like is_primary)
//                     if (existing.is_primary !== (img.is_primary || false)) {
//                         await existing.update({ is_primary: img.is_primary || false }, { transaction: t });
//                     }
//                 } else {
//                     // Create New
//                     await ProductImageV2.create({
//                         product_id: id,
//                         url: img.url,
//                         is_primary: img.is_primary || false
//                     }, { transaction: t });
//                 }
//             }
//         }

//         // Handle Variants with Diff (by size_id and color_id combination)
//         if (Array.isArray(variants)) {
//             // Validate variants
//             variants.forEach((v, index) => {
//                 if (!v.size_id) throw new Error(`Variant at index ${index} is missing 'size_id'.`);
//                 if (!v.color_id) throw new Error(`Variant at index ${index} is missing 'color_id'.`);
//             });

//             const existingVariants = await InventoryV2.findAll({ where: { product_id: id }, transaction: t });

//             // Note: We use size_id + color_id as a unique key for matching variants per product
//             const getVariantKey = (v) => `${v.size_id}-${v.color_id}`;
//             const existingKeys = existingVariants.map(getVariantKey);
//             const incomingKeys = variants.map(getVariantKey);

//             // Delete variants not in incoming list
//             for (const ev of existingVariants) {
//                 if (!incomingKeys.includes(getVariantKey(ev))) {
//                     await ev.destroy({ transaction: t });
//                 }
//             }

//             // Update or Create incoming variants
//             for (const v of variants) {
//                 const existing = existingVariants.find(ev => getVariantKey(ev) === getVariantKey(v));
//                 if (existing) {
//                     await existing.update({
//                         stock: v.stock !== undefined ? v.stock : existing.stock,
//                         price: v.price || validatedBasePrice
//                     }, { transaction: t });
//                 } else {
//                     await InventoryV2.create({
//                         product_id: id,
//                         size_id: v.size_id,
//                         color_id: v.color_id,
//                         stock: v.stock || 0,
//                         price: v.price || validatedBasePrice
//                     }, { transaction: t });
//                 }
//             }
//         }

//         await t.commit();
//         res.json({ success: true, message: 'Product updated successfully' });

//     } catch (error) {
//         if (t) await t.rollback();
//         next(error);
//     }
// };



// PUT /products/:id - Update Product
export const updateProduct = async (req, res, next) => {
    const t = await sequelize.transaction(); // Start transaction for update
    try {
        const { id } = req.params;
        let {
            name,
            description,
            category_id,
            unit_id,
            is_active,
            base_price,
            slug,
            image,
            images,
            variants
        } = req.body;

        // Helper to validate and format price (duplicated for safety in this scope)
        const validatePrice = (value, fieldName) => {
            if (value === undefined || value === null || value === '') return null;
            const num = Number(value);
            if (isNaN(num)) throw new Error(`Invalid price format for ${fieldName}: ${value}`);
            const str = num.toString();
            if (str.includes('.') && str.split('.')[1].length > 2) {
                throw new Error(`Price for ${fieldName} must have at most 2 decimal places: ${value}`);
            }
            return num;
        };

        let validatedBasePrice = base_price;
        if (base_price !== undefined) {
            validatedBasePrice = validatePrice(base_price, 'base_price');
        }

        // Parse JSON strings if necessary
        if (typeof images === 'string') {
            try { images = JSON.parse(images); } catch (e) { console.error('Error parsing images JSON:', e); images = []; }
        }
        if (typeof variants === 'string') {
            try { variants = JSON.parse(variants); } catch (e) { console.error('Error parsing variants JSON:', e); variants = []; }
        }

        // Validate Variant Prices
        if (Array.isArray(variants)) {
            variants.forEach((v, i) => {
                if (v.price !== undefined) {
                    v.price = validatePrice(v.price, `variant[${i}]`);
                }
            });
        }

        const product = await ProductV2.findByPk(id);
        if (!product) {
            await t.rollback();
            return res.status(404).json({ success: false, message: 'Product not found' });
        }

        const mainFiles = req.files?.['image'] || [];
        // Support both 'images' and 'images[]'
        const galleryFiles = [
            ...(req.files?.['images'] || []),
            ...(req.files?.['images[]'] || [])
        ];

        // Logic to determine primary image path
        let imagePath = null;
        if (mainFiles.length > 0) {
            imagePath = `/uploads/products/${mainFiles[0].filename}`;
        }

        const updateData = {
            name,
            description,
            category_id,
            unit_id,
            base_price: validatedBasePrice,
            slug
        };

        // Update active status if provided
        if (is_active !== undefined) {
            updateData.is_active = is_active;
        }

        if (imagePath) updateData.image = imagePath;
        if (typeof image === 'string' && mainFiles.length === 0) updateData.image = image; // Allow clearing or setting via body if no file is uploaded and valid string provided

        await product.update(updateData, { transaction: t });

        // CORRECTION: Logic to merge body images and uploaded files
        // 1. Gather all new file uploads
        const newUploadedImages = [];

        mainFiles.forEach((file, index) => {
            newUploadedImages.push({
                url: `/uploads/products/${file.filename}`,
                is_primary: index === 0 // Assume first main file is primary
            });
        });

        galleryFiles.forEach(file => {
            newUploadedImages.push({
                url: `/uploads/products/${file.filename}`,
                is_primary: false
            });
        });

        // 2. Determine Strategy: Replace (Sync) or Append
        // If 'images' is in body (as array), client is dictating the full state => Sync (delete missing)
        // If 'images' is NOT in body, client is just patching => Append new files, keep old

        const isSyncOperation = Array.isArray(images);

        if (isSyncOperation || newUploadedImages.length > 0) {
            const existingImages = await ProductImageV2.findAll({ where: { product_id: id }, transaction: t });

            // A. Prepare "Desired State" List
            let desiredImages = [];

            if (isSyncOperation) {
                // Start with what client sent in body
                images.forEach(img => {
                    if (img && img.url && typeof img.url === 'string' && img.url.trim() !== '') {
                        desiredImages.push(img);
                    }
                });
                // Add new uploads to this desired state
                // Note: If client sent an existing URL in 'images' AND uploaded it again? Unlikely.
                desiredImages = [...desiredImages, ...newUploadedImages];
            } else {
                // Append Mode: Keep all existing + Add new uploads
                // We convert existing DB records to the "desired" format to simplify processing below
                existingImages.forEach(img => {
                    desiredImages.push({
                        url: img.url,
                        is_primary: img.is_primary
                    });
                });
                desiredImages = [...desiredImages, ...newUploadedImages];
            }

            // B. Deletion Logic (Only applicable if Sync Operation or implicit cleanup/dedupe)
            // If Append Mode, we effectively kept all existing in 'desiredImages', so they won't be deleted.
            // But we still run the diff logic to handle accidental duplicates or if Sync removed some.

            const desiredUrls = desiredImages.map(img => img.url);

            // Delete images that are in DB but NOT in desired list
            // (In Append mode, desiredUrls includes all existingUrls, so nothing deleted)
            const imagesToDelete = existingImages.filter(dbImg => !desiredUrls.includes(dbImg.url));
            if (imagesToDelete.length > 0) {
                await ProductImageV2.destroy({
                    where: {
                        product_id: id,
                        url: imagesToDelete.map(i => i.url)
                    },
                    transaction: t
                });
            }

            // C. Creation / Update Logic
            for (const img of desiredImages) {
                const existing = existingImages.find(e => e.url === img.url);
                if (existing) {
                    // Update Attributes (like is_primary)
                    if (existing.is_primary !== (img.is_primary || false)) {
                        await existing.update({ is_primary: img.is_primary || false }, { transaction: t });
                    }
                } else {
                    // Create New
                    await ProductImageV2.create({
                        product_id: id,
                        url: img.url,
                        is_primary: img.is_primary || false
                    }, { transaction: t });
                }
            }
        }

        // Handle Variants with Diff (by size_id and color_id combination)
        if (Array.isArray(variants)) {
            // Validate variants
            variants.forEach((v, index) => {
                if (!v.size_id) throw new Error(`Variant at index ${index} is missing 'size_id'.`);
                if (!v.color_id) throw new Error(`Variant at index ${index} is missing 'color_id'.`);
            });

            const existingVariants = await InventoryV2.findAll({ where: { product_id: id }, transaction: t });

            // Note: We use size_id + color_id as a unique key for matching variants per product
            const getVariantKey = (v) => `${v.size_id}-${v.color_id}`;
            const existingKeys = existingVariants.map(getVariantKey);
            const incomingKeys = variants.map(getVariantKey);

            // Delete variants not in incoming list
            for (const ev of existingVariants) {
                if (!incomingKeys.includes(getVariantKey(ev))) {
                    await ev.destroy({ transaction: t });
                }
            }

            // Update or Create incoming variants
            for (const v of variants) {
                const existing = existingVariants.find(ev => getVariantKey(ev) === getVariantKey(v));
                if (existing) {
                    await existing.update({
                        stock: v.stock !== undefined ? v.stock : existing.stock,
                        price: v.price || validatedBasePrice
                    }, { transaction: t });
                } else {
                    await InventoryV2.create({
                        product_id: id,
                        size_id: v.size_id,
                        color_id: v.color_id,
                        stock: v.stock || 0,
                        price: v.price || validatedBasePrice
                    }, { transaction: t });
                }
            }
        }

        await t.commit();
        // Emit stock updates only after successful DB commit
        const io = req.app.get('io');
        if (io && Array.isArray(variants)) {
            for (const v of variants) {
                if (v && v.stock !== undefined) {
                    io.emit('stockUpdated', {
                        productId: product.id,
                        stock: v.stock
                    });
                }
            }
        }

        res.json({ success: true, message: 'Product updated successfully' });

    } catch (error) {
        if (t) await t.rollback();
        next(error);
    }
};


// DELETE /products/:id - Soft Delete
export const softDeleteProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const product = await ProductV2.findByPk(id);

        if (!product) {
            return res.status(404).json({ success: false, message: 'Product not found' });
        }

        product.is_active = false;
        await product.save();

        res.json({ success: true, message: 'Product deleted (soft)' });
    } catch (error) {
        console.error('Soft Delete Error:', error);
        res.status(500).json({ success: false, message: 'Internal server error' });
    }
};

// DELETE /products/:id/hard - Hard Delete
export const hardDeleteProduct = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        const { id } = req.params;
        const product = await ProductV2.findByPk(id, {
            include: [
                {
                    model: InventoryV2,
                    as: 'variants',
                    include: [{ model: OrderItemV2, as: 'order_items' }]
                },
                {
                    model: ProductImageV2,
                    as: 'images'
                }
            ]
        });

        if (!product) {
            await t.rollback();
            return res.status(404).json({ success: false, message: 'Product not found' });
        }

        // Check if any variant has order items
        const hasOrders = product.variants.some(v => v.order_items && v.order_items.length > 0);
        if (hasOrders) {
            await t.rollback();
            return res.status(400).json({
                success: false,
                message: 'Cannot hard delete product as it has associated orders. Use soft delete instead.'
            });
        }

        // Collect all file paths to delete
        const filesToDelete = [];
        if (product.image) filesToDelete.push(product.image);
        if (product.images) {
            product.images.forEach(img => {
                if (img.url && !filesToDelete.includes(img.url)) {
                    filesToDelete.push(img.url);
                }
            });
        }

        // Delete related data from DB
        await ProductImageV2.destroy({ where: { product_id: id }, transaction: t });
        await InventoryV2.destroy({ where: { product_id: id }, transaction: t });
        await product.destroy({ transaction: t });

        await t.commit();

        // Physically delete files from disk
        filesToDelete.forEach(filePath => {
            // filePath is usually /uploads/products/filename.jpg
            const absolutePath = path.join(rootPath, filePath.startsWith('/') ? filePath.substring(1) : filePath);
            if (fs.existsSync(absolutePath)) {
                try {
                    fs.unlinkSync(absolutePath);
                    console.log(`Deleted file: ${absolutePath}`);
                } catch (err) {
                    console.error(`Failed to delete file: ${absolutePath}`, err);
                }
            }
        });

        res.json({ success: true, message: 'Product and associated data permanently deleted' });
    } catch (error) {
        if (t) await t.rollback();
        next(error);
    }
};

// POST /products/:id/restore - Restore
export const restoreProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const product = await ProductV2.findByPk(id);

        if (!product) {
            return res.status(404).json({ success: false, message: 'Product not found' });
        }

        product.is_active = true;
        await product.save();

        res.json({ success: true, message: 'Product restored' });
    } catch (error) {
        console.error('Restore Error:', error);
        res.status(500).json({ success: false, message: 'Internal server error' });
    }
};

/* ============================
   BULK UPLOAD PRODUCTS
============================ */
export const bulkUploadProducts = async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Excel file is required' });
        }

        const data = parseExcel(req.file.buffer);
        let processedData = data;
        let columnMap = {}; // Maps weird keys (e.g. __EMPTY) to clean keys (e.g. Category)

        // 1. HEADER DETECTION
        // Check if the first row contains the actual headers (common in reports with Title rows)
        if (data.length > 0) {
            const firstRow = data[0];
            const values = Object.values(firstRow).map(v => v ? v.toString().trim() : '');

            // Heuristic: specific columns we expect
            if (values.includes('Item Group') || values.includes('Style Name')) {
                // Determine Map
                for (const [key, value] of Object.entries(firstRow)) {
                    if (!value) continue;
                    const valStr = value.toString().trim();

                    if (valStr === 'Item Group') columnMap[key] = 'Category';
                    else if (valStr === 'Style Name') columnMap[key] = 'Name';
                    else if (valStr === 'WHOLE SALE PRICE' || valStr === 'Rate') columnMap[key] = 'Price';
                    else if (['S No', 'Total', 'Item wise Total', 'SIR TOTAL', 'TOTAL', '(-50%)', '0.05'].includes(valStr)) {
                        // Skip metadata columns
                    } else {
                        // Assume it's a Size column (e.g., "50 CM", "85/L CM")
                        // Clean up size name if needed? User logic handles it.
                        columnMap[key] = valStr;
                    }
                }
                // Determine Data vs Header rows
                // The current row (index 0) is the header def.
                processedData = data.slice(1);
            }
        }

        const results = {
            total: processedData.length,
            success: 0,
            failed: 0,
            errors: []
        };

        // Cache for lookups
        const sizeCache = {};
        const colorCache = {};

        const getOrCreateSize = async (sizeName) => {
            if (sizeCache[sizeName]) return sizeCache[sizeName];
            let size = await SizeV2.findOne({ where: { name: sizeName }, transaction: t });
            if (!size) {
                const order = parseInt(sizeName.replace(/\D/g, '')) || 999;
                size = await SizeV2.create({ name: sizeName, type: 'Standard', order }, { transaction: t });
            }
            sizeCache[sizeName] = size.id;
            return size.id;
        };

        const getOrCreateColor = async (colorName = 'Standard') => {
            if (colorCache[colorName]) return colorCache[colorName];
            let color = await ColorV2.findOne({ where: { name: colorName }, transaction: t });
            if (!color) {
                color = await ColorV2.create({ name: colorName, hex_code: '#000000' }, { transaction: t });
            }
            colorCache[colorName] = color.id;
            return color.id;
        };

        for (const [index, rawRow] of processedData.entries()) {
            const rowIndex = index + 3; // +2 for Header detection offset (Row 1=Title, Row 2=Headers, Row 3=Data start)

            // 2. NORMALIZE ROW USING MAP
            let row = rawRow;
            if (Object.keys(columnMap).length > 0) {
                row = {};
                // Only copy mapped keys
                for (const [rawKey, rawVal] of Object.entries(rawRow)) {
                    if (columnMap[rawKey]) {
                        row[columnMap[rawKey]] = rawVal;
                    }
                }
            }

            // Flexible Column Mapping
            // Check for 'Item Group', 'Category'
            const categoryName = (row['Category'] || row['Item Group'])?.toString().trim();
            // Check for 'Style Name', 'Name'
            const productName = (row['Name'] || row['Style Name'])?.toString().trim();
            // Optional Price (default 0 if not found)
            let rawPrice = row['Price'] || row['Rate'] || '0';
            let basePrice = 0;

            // Validate Price Strict
            try {
                const numStr = rawPrice.toString().trim();
                const num = Number(numStr);
                if (isNaN(num)) throw new Error(`Invalid price: ${rawPrice}`);
                if (numStr.includes('.') && numStr.split('.')[1].length > 2) {
                    throw new Error(`Price must have max 2 decimal places: ${rawPrice}`);
                }
                basePrice = num;
            } catch (pricingError) {
                results.failed++;
                results.errors.push(`Row ${rowIndex}: ${pricingError.message}`);
                continue;
            }

            // Skip empty rows (e.g. totals at bottom)
            if (!categoryName && !productName) {
                continue; // Just skip silently or log info? 
                // If both missing, likely a spacer or total row which we want to ignore.
            }

            if (!categoryName || !productName) {
                results.failed++;
                results.errors.push(`Row ${rowIndex}: Missing 'Category' or 'Product Name'. Data: ${JSON.stringify(row)}`);
                continue;
            }

            try {
                // 1. Find/Create Category
                let category = await CategoryV2.findOne({ where: { name: categoryName }, transaction: t });
                if (!category) {
                    const slug = categoryName.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '') + '-' + Date.now().toString().slice(-4);
                    category = await CategoryV2.create({
                        name: categoryName,
                        slug: slug,
                        gender: 'Unisex',
                        is_active: true
                    }, { transaction: t });
                }

                // 2. Find/Create Product
                let product = await ProductV2.findOne({
                    where: { name: productName, category_id: category.id },
                    transaction: t
                });

                if (!product) {
                    let productSlug = productName.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '');
                    // Ensure unique slug
                    const count = await ProductV2.count({ where: { slug: productSlug }, transaction: t });
                    if (count > 0) productSlug += `-${Math.floor(Math.random() * 1000)}`;

                    product = await ProductV2.create({
                        name: productName,
                        slug: productSlug,
                        category_id: category.id,
                        unit_id: 1, // Default PCS
                        base_price: basePrice,
                        is_active: true
                    }, { transaction: t });
                } else if (basePrice > 0) {
                    await product.update({ base_price: basePrice }, { transaction: t });
                }

                // 3. Process Sizes (Dynamic Columns)
                // Filter metadata keys to find size columns
                const metadataKeys = ['S No', 'Item Group', 'Category', 'Style Name', 'Name', 'Total', 'Price', 'Rate', 'Description', 'Color', 'SKU'];
                const potentialSizeKeys = Object.keys(row).filter(key =>
                    !metadataKeys.includes(key) &&
                    row[key] !== undefined &&
                    row[key] !== null &&
                    row[key] !== ''
                );

                const colorId = await getOrCreateColor(row['Color'] || 'Standard');

                if (potentialSizeKeys.length > 0) {
                    // New "Matrix" Format
                    for (const sizeName of potentialSizeKeys) {
                        const stockVal = parseInt(row[sizeName]);
                        if (isNaN(stockVal) || stockVal <= 0) continue;

                        const sizeId = await getOrCreateSize(sizeName.toString().trim());

                        const existingInv = await InventoryV2.findOne({
                            where: { product_id: product.id, size_id: sizeId, color_id: colorId },
                            transaction: t
                        });

                        if (existingInv) {
                            await existingInv.update({ stock: existingInv.stock + stockVal }, { transaction: t });
                        } else {
                            await InventoryV2.create({
                                product_id: product.id,
                                size_id: sizeId,
                                color_id: colorId,
                                stock: stockVal,
                                price: basePrice
                            }, { transaction: t });
                        }
                    }
                } else {
                    // Fallback to "Standard" Format (Size/Stock columns)
                    const fallbackSize = row['Size'] || 'Free Size';
                    const fallbackStock = parseInt(row['Stock'] || 0);

                    if (fallbackStock > 0) {
                        const sizeId = await getOrCreateSize(fallbackSize.toString().trim());

                        const existingInv = await InventoryV2.findOne({
                            where: { product_id: product.id, size_id: sizeId, color_id: colorId },
                            transaction: t
                        });

                        if (existingInv) {
                            await existingInv.update({ stock: existingInv.stock + fallbackStock }, { transaction: t });
                        } else {
                            await InventoryV2.create({
                                product_id: product.id,
                                size_id: sizeId,
                                color_id: colorId,
                                stock: fallbackStock,
                                price: basePrice
                            }, { transaction: t });
                        }
                    }
                }

                results.success++;
            } catch (err) {
                results.failed++;
                results.errors.push(`Row ${rowIndex}: ${err.message}`);
                console.error(err);
            }
        }

        await t.commit();
        res.json({ success: true, results });

    } catch (error) {
        if (t) await t.rollback();
        console.error('Bulk Upload Error:', error);
        next(error);
    }
};

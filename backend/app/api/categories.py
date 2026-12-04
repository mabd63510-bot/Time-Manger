from fastapi import APIRouter, Response

from app.api.deps import ConfirmDep, CtxDep
from app.api.schemas import CategoryCreate, CategoryOut, CategoryUpdate
from app.services.categories import CategoryService

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=list[CategoryOut])
def list_categories(ctx: CtxDep) -> list[CategoryOut]:
    return [CategoryOut.model_validate(c) for c in CategoryService(ctx).list_all()]


@router.post("", response_model=CategoryOut, status_code=201)
def create_category(body: CategoryCreate, ctx: CtxDep) -> CategoryOut:
    return CategoryOut.model_validate(CategoryService(ctx).create(body.model_dump()))


@router.get("/{category_id}", response_model=CategoryOut)
def get_category(category_id: str, ctx: CtxDep) -> CategoryOut:
    return CategoryOut.model_validate(CategoryService(ctx).get(category_id))


@router.patch("/{category_id}", response_model=CategoryOut)
def update_category(category_id: str, body: CategoryUpdate, ctx: CtxDep) -> CategoryOut:
    changes = body.model_dump(exclude_unset=True)
    return CategoryOut.model_validate(CategoryService(ctx).update(category_id, changes))


@router.delete("/{category_id}", status_code=204, dependencies=[ConfirmDep])
def delete_category(category_id: str, ctx: CtxDep) -> Response:
    CategoryService(ctx).delete(category_id)
    return Response(status_code=204)

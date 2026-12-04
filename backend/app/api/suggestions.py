from fastapi import APIRouter

from app.api.deps import CtxDep
from app.api.schemas import ConfirmIn, ConfirmOut, SessionOut, SuggestIn, SuggestOut
from app.services.suggestions import SuggestionService

router = APIRouter(prefix="/schedule", tags=["scheduling"])


@router.post("/suggestions", response_model=SuggestOut)
def suggest(body: SuggestIn, ctx: CtxDep) -> SuggestOut:
    """Proposals only: nothing is created. Infeasible plans come back with an explicit report."""
    return SuggestOut.model_validate(SuggestionService(ctx).suggest(body.model_dump()))


@router.post("/suggestions/confirm", response_model=ConfirmOut, status_code=201)
def confirm(body: ConfirmIn, ctx: CtxDep) -> ConfirmOut:
    """Create the chosen sessions (all or none); conflicts return 409 and are never overridden."""
    rows = SuggestionService(ctx).confirm(body.task_id, [s.model_dump() for s in body.sessions])
    return ConfirmOut(created=[SessionOut.model_validate(r) for r in rows])
